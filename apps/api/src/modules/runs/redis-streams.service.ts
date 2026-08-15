import {
  Injectable,
  Logger,
  OnModuleDestroy,
  OnModuleInit,
} from '@nestjs/common';
import Redis from 'ioredis';
import {
  REDIS_CHANNEL_RUN_CONTROL,
  REDIS_CONSUMER_GROUP_API,
  REDIS_STREAM_RUN_EVENTS,
  REDIS_STREAM_RUN_JOBS,
} from './runs.constants.js';

export const REDIS_CLIENT = Symbol('REDIS_CLIENT');

@Injectable()
export class RedisStreamsService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(RedisStreamsService.name);
  readonly client: Redis;

  constructor() {
    const url = process.env.REDIS_URL ?? 'redis://127.0.0.1:6379';
    this.client = new Redis(url, { maxRetriesPerRequest: null });
  }

  async onModuleInit(): Promise<void> {
    await this.ensureConsumerGroup(
      REDIS_STREAM_RUN_EVENTS,
      REDIS_CONSUMER_GROUP_API,
    );
  }

  async onModuleDestroy(): Promise<void> {
    await this.client.quit();
  }

  async ensureConsumerGroup(stream: string, group: string): Promise<void> {
    try {
      await this.client.xgroup('CREATE', stream, group, '0', 'MKSTREAM');
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      if (!message.includes('BUSYGROUP')) {
        throw error;
      }
    }
  }

  async xaddJobs(payload: string): Promise<string> {
    const id = await this.client.xadd(
      REDIS_STREAM_RUN_JOBS,
      '*',
      'payload',
      payload,
    );
    if (!id) {
      throw new Error('Redis XADD to aios:run:jobs returned null');
    }
    return id;
  }

  async publishCancelHint(runId: string): Promise<void> {
    await this.client.publish(
      REDIS_CHANNEL_RUN_CONTROL,
      JSON.stringify({ runId, signal: 'cancel' }),
    );
  }

  async xaddDlq(fields: Record<string, string>): Promise<string> {
    const args: string[] = [];
    for (const [key, value] of Object.entries(fields)) {
      args.push(key, value);
    }
    const id = await this.client.xadd('aios:run:events:dlq', '*', ...args);
    if (!id) {
      throw new Error('Redis XADD to aios:run:events:dlq returned null');
    }
    return id;
  }
}
