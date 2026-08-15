import {
  Injectable,
  Logger,
  OnModuleDestroy,
  OnModuleInit,
} from '@nestjs/common';
import { isRunEventEnvelope, type RunEventEnvelope } from '@aios/shared';
import { RedisStreamsService } from '../runs/redis-streams.service.js';
import {
  EVENT_RECLAIM_INTERVAL_MS,
  EVENT_RECLAIM_MIN_IDLE_MS,
  REDIS_CONSUMER_GROUP_API,
  REDIS_STREAM_RUN_EVENTS,
} from '../runs/runs.constants.js';
import {
  RetryableProjectorError,
  TerminalProjectorError,
} from '../runs/runs.service.js';
import { RunEventsDlqService } from './run-events-dlq.service.js';
import { RunEventsProjectorService } from './run-events-projector.service.js';
import { RealtimeGateway } from './realtime.gateway.js';

@Injectable()
export class RunEventsInboxConsumer implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(RunEventsInboxConsumer.name);
  private readonly consumerName =
    process.env.WORKER_CONSUMER_NAME ?? `api-${process.pid}`;
  private running = false;
  private loopPromise: Promise<void> | null = null;
  private lastReclaimAt = 0;

  constructor(
    private readonly redis: RedisStreamsService,
    private readonly projector: RunEventsProjectorService,
    private readonly dlq: RunEventsDlqService,
    private readonly gateway: RealtimeGateway,
  ) {}

  onModuleInit(): void {
    this.running = true;
    this.loopPromise = this.consumeLoop();
  }

  async onModuleDestroy(): Promise<void> {
    this.running = false;
    await this.loopPromise;
  }

  private async consumeLoop(): Promise<void> {
    while (this.running) {
      try {
        await this.reclaimStaleMessagesIfDue();
        const entries = (await this.redis.client.xreadgroup(
          'GROUP',
          REDIS_CONSUMER_GROUP_API,
          this.consumerName,
          'COUNT',
          20,
          'BLOCK',
          2000,
          'STREAMS',
          REDIS_STREAM_RUN_EVENTS,
          '>',
        )) as [string, [string, string[]][]][] | null;

        if (!entries) {
          continue;
        }

        for (const [, messages] of entries) {
          for (const [streamId, fields] of messages) {
            await this.handleMessage(streamId, fields);
          }
        }
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        this.logger.error(`Event consumer loop error: ${message}`);
      }
    }
  }

  private async handleMessage(
    streamId: string,
    fields: string[],
  ): Promise<void> {
    const payloadIndex = fields.indexOf('payload');
    const raw =
      payloadIndex >= 0 ? fields[payloadIndex + 1] : fields[fields.length - 1];
    if (!raw) {
      await this.redis.client.xack(
        REDIS_STREAM_RUN_EVENTS,
        REDIS_CONSUMER_GROUP_API,
        streamId,
      );
      return;
    }

    let envelope: RunEventEnvelope;
    try {
      const parsed = JSON.parse(raw) as unknown;
      if (!isRunEventEnvelope(parsed)) {
        throw new TerminalProjectorError(
          'Redis event payload does not match RunEventEnvelope',
        );
      }
      envelope = parsed;
    } catch (error) {
      await this.dlq.sendToDlq(
        streamId,
        raw,
        error instanceof Error ? error : new Error(String(error)),
      );
      await this.redis.client.xack(
        REDIS_STREAM_RUN_EVENTS,
        REDIS_CONSUMER_GROUP_API,
        streamId,
      );
      return;
    }

    try {
      const result = await this.projector.project(envelope);
      for (const applied of result.applied) {
        this.gateway.emitFromRuntime(applied);
      }
      await this.redis.client.xack(
        REDIS_STREAM_RUN_EVENTS,
        REDIS_CONSUMER_GROUP_API,
        streamId,
      );
    } catch (error) {
      if (error instanceof RetryableProjectorError) {
        this.logger.warn(`Retryable projector error: ${error.message}`);
        return;
      }
      await this.dlq.sendToDlq(
        streamId,
        envelope,
        error instanceof Error ? error : new Error(String(error)),
      );
      await this.redis.client.xack(
        REDIS_STREAM_RUN_EVENTS,
        REDIS_CONSUMER_GROUP_API,
        streamId,
      );
    }
  }

  private async reclaimStaleMessagesIfDue(): Promise<void> {
    const now = Date.now();
    if (now - this.lastReclaimAt < EVENT_RECLAIM_INTERVAL_MS) {
      return;
    }
    this.lastReclaimAt = now;

    let cursor = '0-0';
    let batches = 0;
    do {
      const result = (await this.redis.client.xautoclaim(
        REDIS_STREAM_RUN_EVENTS,
        REDIS_CONSUMER_GROUP_API,
        this.consumerName,
        EVENT_RECLAIM_MIN_IDLE_MS,
        cursor,
        'COUNT',
        20,
      )) as [string, Array<[string, string[]]>, string[]?];
      cursor = result[0];
      for (const [streamId, fields] of result[1]) {
        await this.handleMessage(streamId, fields);
      }
      batches += 1;
    } while (cursor !== '0-0' && batches < 10);
  }
}
