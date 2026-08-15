import { Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { RedisService } from './common';

@Injectable()
export class AppService {
  constructor(
    private readonly dataSource: DataSource,
    private readonly redis: RedisService,
  ) {}

  health() {
    return {
      status: 'ok' as const,
      service: 'aios-api',
      version: '0.1.0',
    };
  }

  async readiness() {
    await Promise.all([
      this.dataSource.query('SELECT 1'),
      this.redis.streams.ping(),
    ]);
    return {
      status: 'ready' as const,
      database: 'up' as const,
      redis: 'up' as const,
    };
  }
}
