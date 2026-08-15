import { Injectable } from '@nestjs/common';
import { RedisStreamsService } from './redis-streams.service.js';
import { REDIS_LEASE_KEY_PREFIX } from './runs.constants.js';

export interface RunLeaseState {
  workerId: string;
  expiresAt: Date;
}

@Injectable()
export class RunLeaseService {
  constructor(private readonly redis: RedisStreamsService) {}

  private key(runId: string): string {
    return `${REDIS_LEASE_KEY_PREFIX}${runId}`;
  }

  async isHeld(runId: string): Promise<RunLeaseState | null> {
    const key = this.key(runId);
    const raw = await this.redis.client.get(key);
    if (!raw) {
      return null;
    }
    const ttlMs = await this.redis.client.pttl(key);
    if (ttlMs <= 0) {
      return null;
    }
    const parsed = JSON.parse(raw) as { workerId?: unknown };
    if (typeof parsed.workerId !== 'string' || parsed.workerId.length === 0) {
      throw new Error(`Lease for run ${runId} has no valid workerId`);
    }
    return {
      workerId: parsed.workerId,
      expiresAt: new Date(Date.now() + ttlMs),
    };
  }

  async acquire(
    runId: string,
    workerId: string,
    ttlMs: number,
  ): Promise<boolean> {
    const expiresAt = new Date(Date.now() + ttlMs);
    const payload = JSON.stringify({
      workerId,
      expiresAt: expiresAt.toISOString(),
    });
    const result = await this.redis.client.set(
      this.key(runId),
      payload,
      'PX',
      ttlMs,
      'NX',
    );
    return result === 'OK';
  }

  async heartbeat(
    runId: string,
    workerId: string,
    ttlMs: number,
  ): Promise<void> {
    const current = await this.isHeld(runId);
    if (!current || current.workerId !== workerId) {
      throw new Error(`Lease not held by worker ${workerId} for run ${runId}`);
    }
    const expiresAt = new Date(Date.now() + ttlMs);
    const payload = JSON.stringify({
      workerId,
      expiresAt: expiresAt.toISOString(),
    });
    await this.redis.client.set(this.key(runId), payload, 'PX', ttlMs);
  }

  async release(runId: string, workerId: string): Promise<void> {
    const current = await this.isHeld(runId);
    if (current?.workerId === workerId) {
      await this.redis.client.del(this.key(runId));
    }
  }
}
