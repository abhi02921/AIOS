import { Injectable } from '@nestjs/common';
import { RunEventType, type RunEventEnvelope } from '@aios/shared';
import { ApprovalsService } from '../hitl/approvals.service.js';
import {
  type ProjectEventResult,
  RetryableProjectorError,
  RunsService,
  TerminalProjectorError,
} from '../runs/runs.service.js';

export type ProjectResult = ProjectEventResult;

@Injectable()
export class RunEventsProjectorService {
  constructor(
    private readonly runsService: RunsService,
    private readonly approvalsService: ApprovalsService,
  ) {}

  async project(envelope: RunEventEnvelope): Promise<ProjectResult> {
    try {
      return await this.runsService.projectEvent(
        envelope,
        async (em, orderedEnvelope) => {
          if (orderedEnvelope.type === RunEventType.APPROVAL_REQUESTED) {
            await this.approvalsService.projectApprovalRequested(
              orderedEnvelope,
              em,
            );
          }
        },
      );
    } catch (error) {
      if (error instanceof RetryableProjectorError) {
        throw error;
      }
      if (error instanceof TerminalProjectorError) {
        throw error;
      }
      throw error;
    }
  }
}
