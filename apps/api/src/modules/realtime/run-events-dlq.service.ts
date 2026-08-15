import { Injectable, Logger } from '@nestjs/common';
import { RedisStreamsService } from '../runs/redis-streams.service.js';

@Injectable()
export class RunEventsDlqService {
  private readonly logger = new Logger(RunEventsDlqService.name);

  constructor(private readonly redis: RedisStreamsService) {}

  async sendToDlq(
    streamId: string,
    envelope: unknown,
    error: Error,
  ): Promise<void> {
    await this.redis.xaddDlq({
      originalId: streamId,
      event: JSON.stringify(envelope),
      error: error.message,
      failedAt: new Date().toISOString(),
    });
    this.logger.error(
      `Moved event ${streamId} to DLQ: ${error.message}`,
      error.stack,
    );
  }
}
