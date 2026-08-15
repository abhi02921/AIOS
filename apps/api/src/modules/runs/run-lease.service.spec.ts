import { RunLeaseService } from './run-lease.service';

describe('RunLeaseService', () => {
  it('uses the Redis TTL for runtime-owned lease expiry', async () => {
    const client = {
      get: jest.fn().mockResolvedValue(
        JSON.stringify({
          workerId: 'runtime-1',
          token: 'lease-token',
          startedAt: '2026-07-22T00:00:00.000Z',
        }),
      ),
      pttl: jest.fn().mockResolvedValue(15_000),
    };
    const service = new RunLeaseService({ client } as never);

    const lease = await service.isHeld('run-1');

    expect(lease?.workerId).toBe('runtime-1');
    expect(lease?.expiresAt.getTime()).toBeGreaterThan(Date.now());
  });

  it('treats an expired Redis lease as unheld', async () => {
    const client = {
      get: jest
        .fn()
        .mockResolvedValue(JSON.stringify({ workerId: 'runtime-1' })),
      pttl: jest.fn().mockResolvedValue(-2),
    };
    const service = new RunLeaseService({ client } as never);

    await expect(service.isHeld('run-1')).resolves.toBeNull();
  });
});
