import { RunStatus } from '@aios/shared';
import { RUN_TERMINAL_STATUSES } from './runs.constants.js';

const ALLOWED_TRANSITIONS: Record<string, ReadonlySet<string>> = {
  [RunStatus.QUEUED]: new Set([
    RunStatus.RUNNING,
    RunStatus.FAILED,
    RunStatus.CANCELED,
  ]),
  [RunStatus.RUNNING]: new Set([
    RunStatus.AWAITING_APPROVAL,
    RunStatus.COMPLETED,
    RunStatus.FAILED,
    RunStatus.CANCELED,
    RunStatus.HALTED_BUDGET,
  ]),
  [RunStatus.AWAITING_APPROVAL]: new Set([
    RunStatus.RUNNING,
    RunStatus.FAILED,
    RunStatus.CANCELED,
    RunStatus.COMPLETED,
  ]),
};

export class IllegalRunTransitionError extends Error {
  constructor(
    readonly runId: string,
    readonly from: string,
    readonly to: string,
  ) {
    super(`Illegal run transition ${from} -> ${to} for run ${runId}`);
    this.name = 'IllegalRunTransitionError';
  }
}

export function assertRunTransition(
  runId: string,
  current: string,
  next: string,
): void {
  if (current === next) {
    return;
  }
  if (RUN_TERMINAL_STATUSES.has(current)) {
    throw new IllegalRunTransitionError(runId, current, next);
  }
  const allowed = ALLOWED_TRANSITIONS[current];
  if (!allowed?.has(next)) {
    throw new IllegalRunTransitionError(runId, current, next);
  }
}

export function isTerminalRunStatus(status: string): boolean {
  return RUN_TERMINAL_STATUSES.has(status);
}
