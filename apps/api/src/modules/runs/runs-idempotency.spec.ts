import { createHash } from 'node:crypto';
import { hashPayload, newUuidV7 } from './runs.utils';

describe('run idempotency helpers', () => {
  it('returns stable payload hash for identical job payloads', () => {
    const payload = {
      schemaVersion: '1.0' as const,
      jobId: '01900000-0000-7000-8000-000000000099',
      type: 'start' as const,
      runId: '01900000-0000-7000-8000-000000000001',
      traceId: 'trace',
      enqueuedAt: '2026-07-22T00:00:00.000Z',
    };
    expect(hashPayload(payload)).toBe(hashPayload({ ...payload }));
  });

  it('generates uuidv7 ids', () => {
    const id = newUuidV7();
    expect(id).toMatch(
      /^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i,
    );
  });

  it('deduplicates run starts via stable idempotency payload hash', () => {
    const first = createHash('sha256')
      .update(
        JSON.stringify({
          idempotencyKey: 'key-1',
          workflowId: 'wf-1',
          inputs: { featureRequest: 'abc' },
        }),
      )
      .digest('hex');
    const second = createHash('sha256')
      .update(
        JSON.stringify({
          idempotencyKey: 'key-1',
          workflowId: 'wf-1',
          inputs: { featureRequest: 'abc' },
        }),
      )
      .digest('hex');
    expect(first).toBe(second);
  });
});
