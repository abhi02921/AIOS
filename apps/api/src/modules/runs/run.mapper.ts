import { redactSensitiveValue } from '../../common/redaction/redaction.util';
import type { RunSummary, RunStepSummary } from '@aios/shared';
import type { Run } from './entities/run.entity.js';
import type { RunStep } from './entities/run-step.entity.js';

export function toRunSummary(run: Run): RunSummary {
  return {
    id: run.id,
    workflowId: run.workflow_id,
    workflowVersionId: run.workflow_version_id,
    status: run.status as RunSummary['status'],
    triggerType: run.trigger_type as RunSummary['triggerType'],
    totalTokens: run.total_tokens,
    totalCostUsd: Number(run.total_cost_usd),
    durationMs: run.duration_ms,
    traceId: run.trace_id,
    createdAt: run.created_at.toISOString(),
    updatedAt: run.updated_at.toISOString(),
  };
}

export function toRunDetail(run: Run): RunSummary & {
  inputs: Run['inputs'];
  resolvedSpec: Run['resolved_spec'];
  guardrailsSnapshot: Run['guardrails_snapshot'];
  eventSequence: number;
  error: Run['error'];
  startedAt: string | null;
  finishedAt: string | null;
} {
  return {
    ...toRunSummary(run),
    inputs: redactSensitiveValue(run.inputs),
    resolvedSpec: redactSensitiveValue(run.resolved_spec),
    guardrailsSnapshot: run.guardrails_snapshot,
    eventSequence: Number(run.event_sequence),
    error: run.error,
    startedAt: run.started_at?.toISOString() ?? null,
    finishedAt: run.finished_at?.toISOString() ?? null,
  };
}

export function toRunStepSummary(step: RunStep): RunStepSummary {
  return {
    id: step.id,
    runId: step.run_id,
    nodeId: step.node_id,
    nodeType: step.node_type as RunStepSummary['nodeType'],
    name: step.name,
    status: step.status as RunStepSummary['status'],
    attempt: step.attempt,
    input: step.input ?? undefined,
    output: step.output ?? undefined,
    tokens: step.tokens,
    costUsd: Number(step.cost_usd),
    latencyMs: step.latency_ms,
    spanId: step.span_id,
    error: step.error ?? undefined,
    startedAt: step.started_at?.toISOString() ?? undefined,
    finishedAt: step.finished_at?.toISOString() ?? undefined,
  };
}
