import {
  Injectable,
  Logger,
  NotFoundException,
  OnModuleDestroy,
  OnModuleInit,
  UnprocessableEntityException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, EntityManager, LessThan, Repository } from 'typeorm';
import {
  JobType,
  NodeType,
  RunEventType,
  RunStatus,
  StepStatus,
  TriggerType,
  isRunEventEnvelope,
  type JsonObject,
  type RunEventEnvelope,
  type RunJobEnvelope,
} from '@aios/shared';
import { TeamsService } from '../teams/teams.service.js';
import { ToolsService } from '../tools/tools.service';
import { GraphValidatorService } from '../workflows/graph-validator.service.js';
import { WorkflowsService } from '../workflows/workflows.service.js';
import { validationProblem } from '../workspaces/exceptions/problem.exception.js';
import { AgentPinResolver } from './agent-pin.resolver.js';
import { EventInbox } from './entities/event-inbox.entity.js';
import { ProcessedEvent } from './entities/processed-event.entity.js';
import { RunStep } from './entities/run-step.entity.js';
import { Run } from './entities/run.entity.js';
import { JobOutboxService } from './job-outbox.service.js';
import { RunLeaseService } from './run-lease.service.js';
import { RedisStreamsService } from './redis-streams.service.js';
import {
  assertRunTransition,
  IllegalRunTransitionError,
  isTerminalRunStatus,
} from './run-status.guard.js';
import { toRunDetail, toRunStepSummary, toRunSummary } from './run.mapper.js';
import {
  buildResolvedSpec,
  defaultTraceId,
  findTriggerNode,
  mergeGuardrails,
} from './resolved-spec.builder.js';
import {
  QUEUED_STALE_MS,
  RECONCILE_INTERVAL_MS,
  RUNNING_STALE_MS,
  STEP_TERMINAL_STATUSES,
} from './runs.constants.js';
import { decodeCursor, encodeCursor, newUuidV7 } from './runs.utils.js';
import { validateTriggerInputs } from './trigger-input.validator.js';

export class RetryableProjectorError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'RetryableProjectorError';
  }
}

export class TerminalProjectorError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'TerminalProjectorError';
  }
}

const RUN_STATUS_VALUES = new Set<string>(Object.values(RunStatus));
const STEP_STATUS_VALUES = new Set<string>(Object.values(StepStatus));
const NODE_TYPE_VALUES = new Set<string>(Object.values(NodeType));

function readRequiredString(data: JsonObject, field: string): string {
  const value = data[field];
  if (typeof value !== 'string' || value.length === 0) {
    throw new TerminalProjectorError(
      `Runtime event field "${field}" must be a non-empty string`,
    );
  }
  return value;
}

function readOptionalString(data: JsonObject, field: string): string | null {
  const value = data[field];
  if (value === undefined || value === null) {
    return null;
  }
  if (typeof value !== 'string' || value.length === 0) {
    throw new TerminalProjectorError(
      `Runtime event field "${field}" must be a non-empty string or null`,
    );
  }
  return value;
}

function readEnumString(
  data: JsonObject,
  field: string,
  allowed: ReadonlySet<string>,
  fallback?: string,
): string {
  const value = data[field] ?? fallback;
  if (typeof value !== 'string' || !allowed.has(value)) {
    throw new TerminalProjectorError(
      `Runtime event field "${field}" has an unsupported value`,
    );
  }
  return value;
}

function readFiniteNumber(
  data: JsonObject,
  field: string,
  fallback?: number,
): number {
  const value = data[field] ?? fallback;
  const numberValue =
    typeof value === 'number'
      ? value
      : typeof value === 'string' && value.trim().length > 0
        ? Number(value)
        : Number.NaN;
  if (!Number.isFinite(numberValue)) {
    throw new TerminalProjectorError(
      `Runtime event field "${field}" must be a finite number`,
    );
  }
  return numberValue;
}

function readNonNegativeNumber(
  data: JsonObject,
  field: string,
  fallback?: number,
): number {
  const value = readFiniteNumber(data, field, fallback);
  if (value < 0) {
    throw new TerminalProjectorError(
      `Runtime event field "${field}" must be non-negative`,
    );
  }
  return value;
}

function isJsonObject(value: unknown): value is JsonObject {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export interface StartRunResult {
  run: ReturnType<typeof toRunDetail>;
  created: boolean;
}

export interface ProjectEventResult {
  status: 'applied' | 'buffered' | 'duplicate';
  applied: RunEventEnvelope[];
}

export type OrderedEventProjection = (
  em: EntityManager,
  envelope: RunEventEnvelope,
) => Promise<void>;

@Injectable()
export class RunsService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(RunsService.name);
  private reconcileTimer: NodeJS.Timeout | null = null;

  constructor(
    @InjectRepository(Run)
    private readonly runRepo: Repository<Run>,
    @InjectRepository(RunStep)
    private readonly stepRepo: Repository<RunStep>,
    @InjectRepository(EventInbox)
    private readonly inboxRepo: Repository<EventInbox>,
    @InjectRepository(ProcessedEvent)
    private readonly processedRepo: Repository<ProcessedEvent>,
    private readonly dataSource: DataSource,
    private readonly jobOutbox: JobOutboxService,
    private readonly runLease: RunLeaseService,
    private readonly redis: RedisStreamsService,
    private readonly workflowsService: WorkflowsService,
    private readonly graphValidator: GraphValidatorService,
    private readonly agentPinResolver: AgentPinResolver,
    private readonly teamsService: TeamsService,
    private readonly toolsService: ToolsService,
  ) {}

  onModuleInit(): void {
    this.reconcileTimer = setInterval(() => {
      void this.reconcileStaleRuns().catch((error: unknown) => {
        const message = error instanceof Error ? error.message : String(error);
        this.logger.error(`Stale run reconciliation failed: ${message}`);
      });
    }, RECONCILE_INTERVAL_MS);
  }

  onModuleDestroy(): void {
    if (this.reconcileTimer) {
      clearInterval(this.reconcileTimer);
      this.reconcileTimer = null;
    }
  }

  async start(
    dto: {
      workflowId: string;
      version?: number;
      inputs: JsonObject;
    },
    options: {
      idempotencyKey?: string;
      workspaceId?: string;
      triggerType?: string;
      traceId?: string;
    } = {},
  ): Promise<StartRunResult> {
    const workflow = await this.workflowsService.requireActiveWorkflow(
      this.dataSource.manager,
      dto.workflowId,
    );
    const workspaceId = options.workspaceId ?? workflow.workspaceId;
    if (options.idempotencyKey) {
      const existing = await this.runRepo.findOne({
        where: {
          workspace_id: workspaceId,
          idempotency_key: options.idempotencyKey,
        },
      });
      if (existing) {
        return { run: toRunDetail(existing), created: false };
      }
    }

    const versionNumber = dto.version ?? workflow.versionCount;
    if (versionNumber < 1) {
      throw validationProblem(
        `Workflow ${dto.workflowId} has no saved version to run`,
      );
    }
    const version = await this.workflowsService.getVersion(
      dto.workflowId,
      versionNumber,
    );
    const validation = await this.graphValidator.validate(
      version.graphSpec,
      workspaceId,
    );
    if (!validation.valid) {
      throw new UnprocessableEntityException({
        type: 'https://aios.dev/problems/graph-validation',
        title: 'Graph validation failed',
        status: 422,
        detail: 'Workflow graph failed validation at run start',
        errors: validation.errors,
      });
    }

    const trigger = findTriggerNode(version.graphSpec);
    if (!trigger || trigger.type !== 'trigger') {
      throw new UnprocessableEntityException(
        'Workflow is missing a trigger node',
      );
    }

    validateTriggerInputs(trigger.properties.inputSchema, dto.inputs);

    const pins = await buildResolvedSpec(
      version.graphSpec,
      this.agentPinResolver,
      {
        buildTeamSnapshot: (teamId) =>
          this.teamsService.buildTeamSnapshot(teamId),
      },
      this.toolsService,
    );
    const resolvedSpec = {
      graphSpec: version.graphSpec,
      agentPins: pins.agentPins,
      teamSnapshots: pins.teamSnapshots,
      toolSnapshots: pins.toolSnapshots,
    };
    const guardrailsSnapshot = mergeGuardrails(version.graphSpec);
    const traceId = options.traceId ?? defaultTraceId();
    const runId = newUuidV7();

    const run = await this.dataSource.transaction(async (em) => {
      const row = em.create(Run, {
        id: runId,
        workspace_id: workspaceId,
        workflow_id: workflow.id,
        workflow_version_id: version.id,
        status: RunStatus.QUEUED,
        trigger_type: options.triggerType ?? TriggerType.MANUAL,
        inputs: dto.inputs,
        resolved_spec: resolvedSpec,
        guardrails_snapshot: guardrailsSnapshot as JsonObject,
        trace_id: traceId,
        event_sequence: '0',
        idempotency_key: options.idempotencyKey ?? null,
        total_tokens: 0,
        total_cost_usd: '0',
        duration_ms: null,
        error: null,
        started_at: null,
        finished_at: null,
      });
      const saved = await em.save(Run, row);
      const job = this.jobOutbox.buildStartJob(saved, traceId);
      await this.jobOutbox.enqueueInTx(em, saved, job, JobType.START);
      return saved;
    });

    void this.jobOutbox.dispatchPending(10).catch((error: unknown) => {
      const message = error instanceof Error ? error.message : String(error);
      this.logger.error(`Immediate outbox dispatch failed: ${message}`);
    });

    return { run: toRunDetail(run), created: true };
  }

  async getRun(runId: string) {
    const run = await this.runRepo.findOne({ where: { id: runId } });
    if (!run) {
      throw new NotFoundException(`Run ${runId} not found`);
    }
    const steps = await this.stepRepo.find({
      where: { run_id: runId },
      order: { started_at: 'ASC', attempt: 'ASC' },
    });
    const graphNodes = new Map(
      run.resolved_spec.graphSpec.nodes.map((node) => [node.id, node]),
    );
    const nodes: JsonObject = {};
    for (const step of steps) {
      if (!STEP_TERMINAL_STATUSES.has(step.status) || step.output == null) {
        continue;
      }
      const graphNode = graphNodes.get(step.node_id);
      const outputKey =
        graphNode && 'outputKey' in graphNode.properties
          ? String(graphNode.properties.outputKey)
          : step.node_id;
      nodes[outputKey] = step.output;
    }
    return {
      ...toRunDetail(run),
      logicalState: {
        input: run.inputs,
        nodes,
        meta: {
          runId: run.id,
          workflowVersionId: run.workflow_version_id,
          status: run.status,
          totalTokens: run.total_tokens,
          totalCostUsd: Number(run.total_cost_usd),
          traceId: run.trace_id,
        },
      },
    };
  }

  async listRuns(query: {
    workflowId?: string;
    status?: string;
    limit?: number;
    cursor?: string;
  }) {
    const limit = Math.min(query.limit ?? 20, 100);
    const qb = this.runRepo
      .createQueryBuilder('run')
      .orderBy('run.created_at', 'DESC')
      .addOrderBy('run.id', 'DESC')
      .take(limit + 1);

    if (query.workflowId) {
      qb.andWhere('run.workflow_id = :workflowId', {
        workflowId: query.workflowId,
      });
    }
    if (query.status) {
      qb.andWhere('run.status = :status', { status: query.status });
    }
    if (query.cursor) {
      const decoded = decodeCursor(query.cursor);
      qb.andWhere(
        '(run.created_at < :createdAt OR (run.created_at = :createdAt AND run.id < :id))',
        { createdAt: decoded.createdAt, id: decoded.id },
      );
    }

    const rows = await qb.getMany();
    const hasMore = rows.length > limit;
    const items = rows.slice(0, limit).map(toRunSummary);
    const nextCursor =
      hasMore && items.length > 0
        ? encodeCursor(
            items[items.length - 1].id,
            new Date(items[items.length - 1].createdAt),
          )
        : null;
    return { items, nextCursor };
  }

  async listSteps(runId: string, limit = 100, cursor?: string) {
    const run = await this.runRepo.findOne({ where: { id: runId } });
    if (!run) {
      throw new NotFoundException(`Run ${runId} not found`);
    }
    const qb = this.stepRepo
      .createQueryBuilder('step')
      .where('step.run_id = :runId', { runId })
      .orderBy('step.created_at', 'ASC')
      .addOrderBy('step.id', 'ASC')
      .take(Math.min(limit, 100) + 1);
    if (cursor) {
      const decoded = decodeCursor(cursor);
      qb.andWhere(
        '(step.created_at > :createdAt OR (step.created_at = :createdAt AND step.id > :id))',
        { createdAt: decoded.createdAt, id: decoded.id },
      );
    }
    const rows = await qb.getMany();
    const hasMore = rows.length > limit;
    const items = rows.slice(0, limit).map(toRunStepSummary);
    const nextCursor =
      hasMore && items.length > 0
        ? encodeCursor(
            items[items.length - 1].id,
            new Date(items[items.length - 1].startedAt ?? run.created_at),
          )
        : null;
    return { items, nextCursor };
  }

  async cancel(
    runId: string,
  ): Promise<{ runId: string; status: 'cancelRequested' }> {
    const run = await this.runRepo.findOne({ where: { id: runId } });
    if (!run) {
      throw new NotFoundException(`Run ${runId} not found`);
    }
    if (isTerminalRunStatus(run.status)) {
      return { runId, status: 'cancelRequested' };
    }

    await this.dataSource.transaction(async (em) => {
      const job = this.jobOutbox.buildCancelJob(run, run.trace_id);
      await this.jobOutbox.enqueueInTx(em, run, job, JobType.CANCEL);
    });
    await this.redis.publishCancelHint(runId);
    void this.jobOutbox.dispatchPending(10).catch((error: unknown) => {
      const message = error instanceof Error ? error.message : String(error);
      this.logger.error(`Cancel outbox dispatch failed: ${message}`);
    });
    return { runId, status: 'cancelRequested' };
  }

  async enqueueResumeJob(
    em: EntityManager,
    run: Run,
    decision: NonNullable<RunJobEnvelope['decision']>,
    dedupKey: string,
  ): Promise<void> {
    const job = this.jobOutbox.buildResumeJob(
      run.id,
      run.workflow_version_id,
      run.trace_id,
      decision,
    );
    await this.jobOutbox.enqueueInTx(em, run, job, dedupKey);
  }

  async getRunEntity(runId: string, em?: EntityManager): Promise<Run> {
    const repo = em ? em.getRepository(Run) : this.runRepo;
    const run = await repo.findOne({ where: { id: runId } });
    if (!run) {
      throw new NotFoundException(`Run ${runId} not found`);
    }
    return run;
  }

  async getNextExpectedEventSequence(runId: string): Promise<number> {
    const run = await this.runRepo.findOne({
      where: { id: runId },
      select: { id: true, event_sequence: true },
    });
    if (!run) {
      throw new TerminalProjectorError(`Run ${runId} not found`);
    }
    return Number(run.event_sequence) + 1;
  }

  async projectEvent(
    envelope: RunEventEnvelope,
    projectOrderedEvent?: OrderedEventProjection,
  ): Promise<ProjectEventResult> {
    return this.dataSource.transaction(async (em) => {
      const run = await em.findOne(Run, {
        where: { id: envelope.runId },
        lock: { mode: 'pessimistic_write' },
      });
      if (!run) {
        throw new TerminalProjectorError(`Run ${envelope.runId} not found`);
      }

      const existingInbox = await em.findOne(EventInbox, {
        where: {
          run_id: envelope.runId,
          sequence_no: String(envelope.sequence),
        },
      });
      if (existingInbox && existingInbox.id !== envelope.eventId) {
        throw new TerminalProjectorError(
          `Conflicting event IDs for run ${envelope.runId} sequence ${envelope.sequence}`,
        );
      }

      const wasAlreadyReceived = existingInbox != null;
      if (!existingInbox) {
        await em.save(
          EventInbox,
          em.create(EventInbox, {
            id: envelope.eventId,
            run_id: envelope.runId,
            sequence_no: String(envelope.sequence),
            event_type: envelope.type,
            payload: envelope as unknown as JsonObject,
          }),
        );
      }

      const applied: RunEventEnvelope[] = [];
      while (true) {
        const nextSequence = BigInt(run.event_sequence) + 1n;
        const nextInbox = await em.findOne(EventInbox, {
          where: {
            run_id: envelope.runId,
            sequence_no: nextSequence.toString(),
          },
        });
        if (!nextInbox) {
          break;
        }

        const processed = await em.findOne(ProcessedEvent, {
          where: { event_inbox_id: nextInbox.id },
        });
        if (processed) {
          throw new TerminalProjectorError(
            `Run ${envelope.runId} sequence ${nextSequence} is processed but its projection pointer is stale`,
          );
        }

        if (!isRunEventEnvelope(nextInbox.payload)) {
          throw new TerminalProjectorError(
            `Stored event ${nextInbox.id} does not match RunEventEnvelope`,
          );
        }
        const nextEnvelope = nextInbox.payload;
        await this.applyProjection(em, run, nextEnvelope);
        await projectOrderedEvent?.(em, nextEnvelope);

        run.event_sequence = nextSequence.toString();
        await em.save(
          ProcessedEvent,
          em.create(ProcessedEvent, {
            id: newUuidV7(),
            event_inbox_id: nextInbox.id,
            run_id: envelope.runId,
          }),
        );
        applied.push(nextEnvelope);
      }

      await em.save(Run, run);
      const currentApplied = applied.some(
        (item) => item.eventId === envelope.eventId,
      );
      return {
        status: currentApplied
          ? 'applied'
          : wasAlreadyReceived
            ? 'duplicate'
            : 'buffered',
        applied,
      };
    });
  }

  private async applyProjection(
    em: EntityManager,
    run: Run,
    envelope: RunEventEnvelope,
  ): Promise<void> {
    switch (envelope.type) {
      case RunEventType.RUN_STATUS_CHANGED:
        await this.applyRunStatusChanged(em, run, envelope);
        break;
      case RunEventType.STEP_STARTED:
        await this.applyStepStarted(em, run, envelope);
        break;
      case RunEventType.STEP_FINISHED:
        await this.applyStepFinished(em, run, envelope);
        break;
      case RunEventType.RUN_FINISHED:
        await this.applyRunFinished(em, run, envelope);
        break;
      case RunEventType.APPROVAL_REQUESTED:
        break;
      case RunEventType.STEP_PROGRESS:
        break;
    }
  }

  private async applyRunStatusChanged(
    em: EntityManager,
    run: Run,
    envelope: RunEventEnvelope,
  ): Promise<void> {
    const nextStatus = readEnumString(
      envelope.data,
      'status',
      RUN_STATUS_VALUES,
    );
    try {
      assertRunTransition(run.id, run.status, nextStatus);
    } catch (error) {
      if (error instanceof IllegalRunTransitionError) {
        throw new TerminalProjectorError(error.message);
      }
      throw error;
    }
    run.status = nextStatus;
    if (nextStatus === RunStatus.RUNNING && !run.started_at) {
      run.started_at = new Date(envelope.occurredAt);
    }
    await em.save(Run, run);
  }

  private async applyStepStarted(
    em: EntityManager,
    run: Run,
    envelope: RunEventEnvelope,
  ): Promise<void> {
    const data = envelope.data;
    const stepId = readRequiredString(data, 'stepId');
    const nodeId = readRequiredString(data, 'nodeId');
    const attempt = readNonNegativeNumber(data, 'attempt', 1);
    if (!Number.isInteger(attempt) || attempt < 1) {
      throw new TerminalProjectorError(
        'Runtime event field "attempt" must be a positive integer',
      );
    }
    const existing = await em.findOne(RunStep, {
      where: { run_id: run.id, node_id: nodeId, attempt },
    });
    if (existing) {
      if (STEP_TERMINAL_STATUSES.has(existing.status)) {
        return;
      }
      existing.status = StepStatus.RUNNING;
      existing.started_at = new Date(envelope.occurredAt);
      await em.save(RunStep, existing);
      return;
    }
    await em.save(
      RunStep,
      em.create(RunStep, {
        id: stepId,
        run_id: run.id,
        node_id: nodeId,
        node_type: readEnumString(data, 'nodeType', NODE_TYPE_VALUES),
        name:
          data.name === undefined ? nodeId : readRequiredString(data, 'name'),
        status: StepStatus.RUNNING,
        attempt,
        parent_step_id: readOptionalString(data, 'parentStepId'),
        span_id: readOptionalString(data, 'spanId'),
        input: data.inputSummary ?? null,
        output: null,
        tokens: 0,
        cost_usd: '0',
        latency_ms: null,
        error: null,
        started_at: new Date(envelope.occurredAt),
        finished_at: null,
      }),
    );
  }

  private async applyStepFinished(
    em: EntityManager,
    run: Run,
    envelope: RunEventEnvelope,
  ): Promise<void> {
    const data = envelope.data;
    const stepId = readRequiredString(data, 'stepId');
    const step = await em.findOne(RunStep, {
      where: { id: stepId },
    });
    if (!step) {
      throw new TerminalProjectorError(
        `Step ${stepId} not found for run ${run.id}`,
      );
    }
    if (STEP_TERMINAL_STATUSES.has(step.status)) {
      return;
    }
    step.status = readEnumString(
      data,
      'status',
      STEP_STATUS_VALUES,
      StepStatus.SUCCEEDED,
    );
    step.output = data.outputSummary ?? data.output ?? null;
    step.tokens = readNonNegativeNumber(data, 'tokens', 0);
    step.cost_usd = String(readNonNegativeNumber(data, 'costUsd', 0));
    step.latency_ms = readNonNegativeNumber(data, 'latencyMs', 0);
    step.error = data.error ?? null;
    step.finished_at = new Date(envelope.occurredAt);
    await em.save(RunStep, step);
  }

  private async applyRunFinished(
    em: EntityManager,
    run: Run,
    envelope: RunEventEnvelope,
  ): Promise<void> {
    const nextStatus = readEnumString(
      envelope.data,
      'status',
      RUN_STATUS_VALUES,
      run.status,
    );
    try {
      assertRunTransition(run.id, run.status, nextStatus);
    } catch (error) {
      if (error instanceof IllegalRunTransitionError) {
        throw new TerminalProjectorError(error.message);
      }
      throw error;
    }
    run.status = nextStatus;
    run.finished_at = new Date(envelope.occurredAt);
    if (envelope.data.durationMs !== undefined) {
      run.duration_ms = readNonNegativeNumber(envelope.data, 'durationMs');
    }
    if (envelope.data.error !== undefined && envelope.data.error !== null) {
      if (!isJsonObject(envelope.data.error)) {
        throw new TerminalProjectorError(
          'Runtime event field "error" must be an object',
        );
      }
      run.error = envelope.data.error;
    }
    await em.save(Run, run);
  }

  async reconcileStaleRuns(): Promise<number> {
    const now = Date.now();
    let reconciled = 0;

    const staleQueued = await this.runRepo.find({
      where: {
        status: RunStatus.QUEUED,
        created_at: LessThan(new Date(now - QUEUED_STALE_MS)),
      },
      take: 50,
    });
    for (const run of staleQueued) {
      await this.jobOutbox.dispatchPending(10);
      const lease = await this.runLease.isHeld(run.id);
      if (!lease) {
        run.status = RunStatus.FAILED;
        run.error = {
          code: 'STALE_QUEUED',
          message: 'Run remained queued without worker pickup',
        };
        run.finished_at = new Date();
        await this.runRepo.save(run);
        reconciled += 1;
      }
    }

    const staleRunning = await this.runRepo.find({
      where: { status: RunStatus.RUNNING },
      take: 50,
    });
    for (const run of staleRunning) {
      const lease = await this.runLease.isHeld(run.id);
      const staleByTime =
        run.started_at && run.started_at.getTime() < now - RUNNING_STALE_MS;
      if (!lease && staleByTime) {
        run.status = RunStatus.FAILED;
        run.error = {
          code: 'WORKER_LOST',
          message: 'Worker lease expired or missing',
        };
        run.finished_at = new Date();
        await this.runRepo.save(run);
        reconciled += 1;
      }
    }

    return reconciled;
  }

  async triggerPublicRun(
    workflowId: string,
    inputs: JsonObject,
    idempotencyKey?: string,
  ): Promise<StartRunResult> {
    return this.start(
      { workflowId, inputs },
      {
        idempotencyKey,
        triggerType: TriggerType.API,
      },
    );
  }
}
