import { Injectable, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import Redis, { type RedisOptions } from 'ioredis';
import type { AppConfiguration } from '../../config/configuration.factory';
import { REDIS_STREAM_FIELD } from '../constants/redis.constants';
import { createStructuredLogger } from '../logger/structured-logger.util';

export type RedisMessageHandler = (
  channel: string,
  message: string,
) => void | Promise<void>;

@Injectable()
export class RedisService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = createStructuredLogger(RedisService.name);
  private streamsClient!: Redis;
  private publisherClient!: Redis;
  private subscriberClient!: Redis;
  private subscriberHandler?: RedisMessageHandler;

  constructor(
    private readonly configService: ConfigService<AppConfiguration>,
  ) {}

  onModuleInit(): void {
    const redisUrl = this.configService.getOrThrow('redis.url', {
      infer: true,
    });
    const options = {
      maxRetriesPerRequest: null,
      enableReadyCheck: true,
      lazyConnect: false,
    };

    this.streamsClient = this.createClient('streams', redisUrl, options);
    this.publisherClient = this.createClient('publisher', redisUrl, options);
    this.subscriberClient = this.createClient('subscriber', redisUrl, {
      ...options,
      lazyConnect: true,
    });
  }

  async onModuleDestroy(): Promise<void> {
    await Promise.all([
      this.quitClient(this.streamsClient, 'streams'),
      this.quitClient(this.publisherClient, 'publisher'),
      this.quitClient(this.subscriberClient, 'subscriber'),
    ]);
  }

  get streams(): Redis {
    this.assertInitialized(this.streamsClient, 'streams');
    return this.streamsClient;
  }

  get publisher(): Redis {
    this.assertInitialized(this.publisherClient, 'publisher');
    return this.publisherClient;
  }

  get subscriber(): Redis {
    this.assertInitialized(this.subscriberClient, 'subscriber');
    return this.subscriberClient;
  }

  async publish(channel: string, message: string): Promise<number> {
    return this.publisher.publish(channel, message);
  }

  async subscribe(
    channels: string | readonly string[],
    handler: RedisMessageHandler,
  ): Promise<void> {
    if (this.subscriberHandler) {
      throw new Error('Redis subscriber already has an active handler.');
    }

    this.subscriberHandler = handler;
    this.subscriber.on('message', (channel, message) => {
      void this.dispatchSubscriberMessage(channel, message);
    });

    if (this.subscriber.status !== 'ready') {
      await this.subscriber.connect();
    }

    const channelList =
      typeof channels === 'string' ? [channels] : Array.from(channels);
    await this.subscriber.subscribe(...channelList);
  }

  async unsubscribe(...channels: string[]): Promise<void> {
    if (channels.length === 0) {
      await this.subscriber.unsubscribe();
      return;
    }

    await this.subscriber.unsubscribe(...channels);
  }

  async xadd(
    stream: string,
    payload: string,
    extraFields: Record<string, string> = {},
  ): Promise<string> {
    const fields = [REDIS_STREAM_FIELD.PAYLOAD, payload];

    for (const [key, value] of Object.entries(extraFields)) {
      fields.push(key, value);
    }

    const entryId = await this.streams.xadd(stream, '*', ...fields);
    if (entryId === null) {
      throw new Error(`Failed to append entry to Redis stream "${stream}".`);
    }

    return entryId;
  }

  async ensureConsumerGroup(
    stream: string,
    group: string,
    startId = '0',
  ): Promise<void> {
    try {
      await this.streams.xgroup('CREATE', stream, group, startId, 'MKSTREAM');
    } catch (error) {
      if (!this.isBusyGroupError(error)) {
        throw error;
      }
    }
  }

  private createClient(
    role: 'publisher' | 'streams' | 'subscriber',
    url: string,
    options: RedisOptions,
  ): Redis {
    const client = new Redis(url, options);
    client.on('error', (error: Error) => {
      this.logger.error(`Redis ${role} client error`, error, { role });
    });
    return client;
  }

  private async dispatchSubscriberMessage(
    channel: string,
    message: string,
  ): Promise<void> {
    if (!this.subscriberHandler) {
      return;
    }

    try {
      await this.subscriberHandler(channel, message);
    } catch (error) {
      this.logger.error('Redis subscriber handler failed', error, { channel });
      throw error;
    }
  }

  private async quitClient(
    client: Redis | undefined,
    role: string,
  ): Promise<void> {
    if (!client || client.status === 'end') {
      return;
    }

    try {
      await client.quit();
    } catch (error) {
      this.logger.error(`Failed to close Redis ${role} client`, error, {
        role,
      });
      client.disconnect();
    }
  }

  private assertInitialized(
    client: Redis | undefined,
    role: string,
  ): asserts client is Redis {
    if (!client) {
      throw new Error(`Redis ${role} client is not initialized.`);
    }
  }

  private isBusyGroupError(error: unknown): boolean {
    return error instanceof Error && error.message.includes('BUSYGROUP');
  }
}
