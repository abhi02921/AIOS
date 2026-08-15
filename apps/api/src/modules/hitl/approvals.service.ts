import {
  ConflictException,
  Injectable,
  NotFoundException,
  UnprocessableEntityException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, EntityManager, Repository } from 'typeorm';
import {
  ApprovalAction,
  ApprovalStatus,
  RunStatus,
  type RunEventEnvelope,
} from '@aios/shared';
import { ProblemType } from '../../common/constants/app.constants';
import { ProblemDetailsException } from '../../common/exceptions/problem-details.exception';
import { JobOutboxService } from '../runs/job-outbox.service.js';
import { RunsService } from '../runs/runs.service.js';
import { JobOutbox } from '../runs/entities/job-outbox.entity.js';
import {
  decodeCursor,
  encodeCursor,
  hashPayload,
  newUuidV7,
} from '../runs/runs.utils.js';
import { ApprovalDecisionDto } from './dto/approval-decision.dto.js';
import { ApprovalRequest } from './entities/approval-request.entity.js';
import { toApprovalDetail, toApprovalSummary } from './approval.mapper.js';
import { validateApprovalEdit } from './approval-payload.validator.js';

@Injectable()
export class ApprovalsService {
  constructor(
    @InjectRepository(ApprovalRequest)
    private readonly approvalRepo: Repository<ApprovalRequest>,
    private readonly dataSource: DataSource,
    private readonly runsService: RunsService,
    private readonly jobOutbox: JobOutboxService,
  ) {}

  async list(query: { status?: string; limit?: number; cursor?: string }) {
    const limit = Math.min(query.limit ?? 20, 100);
    const qb = this.approvalRepo
      .createQueryBuilder('approval')
      .orderBy('approval.requested_at', 'DESC')
      .addOrderBy('approval.id', 'DESC')
      .take(limit + 1);
    if (query.status) {
      qb.andWhere('approval.status = :status', { status: query.status });
    }
    if (query.cursor) {
      const decoded = decodeCursor(query.cursor);
      qb.andWhere(
        '(approval.requested_at < :requestedAt OR (approval.requested_at = :requestedAt AND approval.id < :id))',
        { requestedAt: decoded.createdAt, id: decoded.id },
      );
    }
    const rows = await qb.getMany();
    const hasMore = rows.length > limit;
    const items = rows.slice(0, limit).map(toApprovalSummary);
    const lastItem = items.at(-1);
    const nextCursor =
      hasMore && lastItem
        ? encodeCursor(lastItem.id, new Date(lastItem.requestedAt))
        : null;
    return { items, nextCursor };
  }

  async getDetail(approvalId: string) {
    const row = await this.approvalRepo.findOne({ where: { id: approvalId } });
    if (!row) {
      throw new NotFoundException(`Approval ${approvalId} not found`);
    }
    return toApprovalDetail(row);
  }

  async projectApprovalRequested(
    envelope: RunEventEnvelope,
    em?: EntityManager,
  ): Promise<void> {
    const approvalRepo = em
      ? em.getRepository(ApprovalRequest)
      : this.approvalRepo;
    const data = envelope.data;
    const approvalId =
      typeof data.approvalId === 'string' ? data.approvalId : newUuidV7();
    if (typeof data.stepId !== 'string') {
      throw new UnprocessableEntityException(
        'approval.requested event is missing a valid stepId',
      );
    }
    const runStepId = data.stepId;
    const existingPending = await approvalRepo.findOne({
      where: { run_step_id: runStepId, status: ApprovalStatus.PENDING },
    });
    if (existingPending) {
      return;
    }
    const row = approvalRepo.create({
      id: approvalId,
      run_id: envelope.runId,
      run_step_id: runStepId,
      status: ApprovalStatus.PENDING,
      payload: data,
      edited_payload: null,
      decision_comment: null,
      decided_by: null,
      requested_at: new Date(envelope.occurredAt),
      decided_at: null,
    });
    await approvalRepo.save(row);
  }

  async decide(
    approvalId: string,
    dto: ApprovalDecisionDto,
    idempotencyKey: string,
  ) {
    if (dto.action === ApprovalAction.EDIT && !dto.editedPayload) {
      throw new UnprocessableEntityException(
        'editedPayload is required for edit action',
      );
    }

    const payloadHash = hashPayload({
      action: dto.action,
      comment: dto.comment ?? null,
      editedPayload: dto.editedPayload ?? null,
    });

    return this.dataSource
      .transaction(async (em) => {
        const approval = await em.findOne(ApprovalRequest, {
          where: { id: approvalId },
          lock: { mode: 'pessimistic_write' },
        });
        if (!approval) {
          throw new NotFoundException(`Approval ${approvalId} not found`);
        }

        if (dto.action === ApprovalAction.EDIT) {
          const editedPayload = dto.editedPayload;
          if (!editedPayload) {
            throw new UnprocessableEntityException(
              'editedPayload is required for edit action',
            );
          }
          const editableSchema = approval.payload.editableSchema;
          if (
            !editableSchema ||
            typeof editableSchema !== 'object' ||
            Array.isArray(editableSchema)
          ) {
            throw new UnprocessableEntityException(
              'This approval does not allow payload edits',
            );
          }

          const validation = validateApprovalEdit(
            editableSchema,
            editedPayload,
          );
          if (!validation.valid) {
            throw new ProblemDetailsException({
              type: ProblemType.VALIDATION,
              title: 'Validation failed',
              status: 422,
              detail:
                'The edited approval payload does not match the editable schema.',
              errors: validation.errors,
            });
          }
        }

        if (approval.status !== ApprovalStatus.PENDING) {
          const outbox = await em.findOne(JobOutbox, {
            where: {
              run_id: approval.run_id,
              dedup_key: `resume:${approval.id}`,
            },
          });
          const priorDecision = outbox?.payload.decision;
          const priorHash =
            outbox != null
              ? hashPayload({
                  action: priorDecision?.action ?? null,
                  comment: priorDecision?.comment ?? null,
                  editedPayload: priorDecision?.editedPayload ?? null,
                })
              : null;
          if (
            priorDecision?.idempotencyKey === idempotencyKey &&
            priorHash === payloadHash
          ) {
            return {
              approvalId: approval.id,
              status: approval.status,
              runId: approval.run_id,
              idempotent: true,
            };
          }
          throw new ConflictException('Approval has already been decided');
        }

        const run = await this.runsService.getRunEntity(approval.run_id, em);
        if (run.status !== RunStatus.AWAITING_APPROVAL) {
          throw new ConflictException(
            `Run ${run.id} is not awaiting approval (status=${run.status})`,
          );
        }

        const nextStatus =
          dto.action === ApprovalAction.APPROVE
            ? ApprovalStatus.APPROVED
            : dto.action === ApprovalAction.REJECT
              ? ApprovalStatus.REJECTED
              : ApprovalStatus.EDITED;

        approval.status = nextStatus;
        approval.decision_comment = dto.comment ?? null;
        approval.decided_by = 'reviewer';
        approval.decided_at = new Date();
        if (dto.action === ApprovalAction.EDIT) {
          approval.edited_payload = dto.editedPayload ?? null;
        }
        await em.save(ApprovalRequest, approval);

        await this.runsService.enqueueResumeJob(
          em,
          run,
          {
            approvalId: approval.id,
            action: dto.action,
            editedPayload: dto.editedPayload,
            comment: dto.comment,
            idempotencyKey,
          },
          `resume:${approval.id}`,
        );

        return {
          approvalId: approval.id,
          status: approval.status,
          runId: approval.run_id,
          idempotent: false,
        };
      })
      .then((result) => {
        void this.jobOutbox.dispatchPending(10);
        return result;
      });
  }
}
