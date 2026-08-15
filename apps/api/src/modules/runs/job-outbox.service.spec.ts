import { hashPayload, newUuidV7 } from './runs.utils';

describe('JobOutboxService envelope shape', () => {
  it('uses uuidv7 jobId and stable payload hash for outbox dedup', () => {
    const jobId = newUuidV7();
    const payload = {
      schemaVersion: '1.0' as const,
      jobId,
      type: 'start' as const,
      runId: '01900000-0000-7000-8000-000000000010',
      workflowVersionId: '01900000-0000-7000-8000-000000000011',
      resolvedSpec: {
        graphSpec: {
          schemaVersion: '1.0' as const,
          meta: { name: 'x' },
          nodes: [],
          edges: [],
        },
        agentPins: {},
        teamSnapshots: {},
        toolSnapshots: {},
      },
      inputs: { featureRequest: 'test' },
      traceId: 'trace-123',
      enqueuedAt: '2026-07-22T00:00:00.000Z',
    };

    expect(payload.jobId).toMatch(/^[0-9a-f-]{36}$/i);
    expect(hashPayload(payload)).toHaveLength(64);
    expect(hashPayload(payload)).toBe(hashPayload({ ...payload }));
  });

  it('supports multiple jobs per run via distinct dedup keys', () => {
    const runId = '01900000-0000-7000-8000-000000000010';
    const keys = ['start', 'resume:approval-1', 'cancel'];
    const hashes = keys.map((dedupKey) =>
      hashPayload({
        schemaVersion: '1.0',
        jobId: newUuidV7(),
        type: dedupKey.startsWith('resume')
          ? 'resume'
          : (dedupKey as 'start' | 'cancel'),
        runId,
        traceId: 'trace',
        enqueuedAt: '2026-07-22T00:00:00.000Z',
        dedupKey,
      }),
    );
    expect(new Set(hashes).size).toBe(3);
  });
});
