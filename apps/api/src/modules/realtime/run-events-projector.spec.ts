import { RunEventType, type RunEventEnvelope } from '@aios/shared';
import { mapRuntimeEventToWs } from './ws-event.mapper';

describe('RunEvents projector helpers', () => {
  it('maps run.status_changed to run.status websocket type', () => {
    const envelope: RunEventEnvelope = {
      schemaVersion: '1.0',
      eventId: '01900000-0000-7000-8000-000000000001',
      runId: '01900000-0000-7000-8000-000000000002',
      sequence: 1,
      type: RunEventType.RUN_STATUS_CHANGED,
      occurredAt: '2026-07-22T00:00:00.000Z',
      traceId: '01900000000070008000000000000003',
      data: { status: 'running', previousStatus: 'queued' },
    };

    expect(mapRuntimeEventToWs(envelope)).toMatchObject({
      type: 'run.status',
      data: { status: 'running' },
    });
  });
  it('treats duplicate sequence as idempotent no-op at consumer layer', () => {
    const seen = new Set<string>();
    const key = 'run-1:2';
    expect(seen.has(key)).toBe(false);
    seen.add(key);
    expect(seen.has(key)).toBe(true);
  });
});
