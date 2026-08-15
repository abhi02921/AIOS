import type { RunEventEnvelope } from '@aios/shared';
import { RunEventType } from '@aios/shared';

export interface WsRunEventEnvelope {
  schemaVersion: '1.0';
  eventId: string;
  runId: string;
  sequence: number;
  type: string;
  occurredAt: string;
  traceId: string;
  data: Record<string, unknown>;
}

export function mapRuntimeEventToWs(
  envelope: RunEventEnvelope,
): WsRunEventEnvelope {
  const type =
    envelope.type === RunEventType.RUN_STATUS_CHANGED
      ? 'run.status'
      : envelope.type;

  const data = { ...envelope.data } as Record<string, unknown>;
  if (envelope.type === RunEventType.RUN_STATUS_CHANGED) {
    delete data.previousStatus;
  }
  if (envelope.type === RunEventType.RUN_FINISHED) {
    data.totals = {
      tokens: data.totalTokens ?? data.tokens,
      costUsd: data.totalCostUsd ?? data.costUsd,
      durationMs: data.durationMs,
    };
  }

  return {
    schemaVersion: '1.0',
    eventId: envelope.eventId,
    runId: envelope.runId,
    sequence: envelope.sequence,
    type,
    occurredAt: envelope.occurredAt,
    traceId: envelope.traceId,
    data,
  };
}
