import {
  Injectable,
  Logger,
  OnModuleDestroy,
  OnModuleInit,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { EntityManager, LessThanOrEqual, Repository } from 'typeorm';
import type { RunJobEnvelope } from '@aios/shared';
import { JobOutbox } from './entities/job-outbox.entity.js';
import { Run } from './entities/run.entity.js';
import { RedisStreamsService } from './redis-streams.service.js';
import {
  DISPATCH_BATCH_SIZE,
  DISPATCH_INTERVAL_MS,
  OUTBOX_BASE_BACKOFF_MS,
  OUTBOX_MAX_ATTEMPTS,
} from './runs.constants.js';
import { hashPayload, newUuidV7 } from './runs.utils.js';

@Injectable()
export class JobOutboxService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(JobOutboxService.name);
  private timer: NodeJS.Timeout | null = null;

  constructor(
    @InjectRepository(JobOutbox)
    private readonly outboxRepo: Repository<JobOutbox>,
    private readonly redis: RedisStreamsService,
  ) {}

  onModuleInit(): void {
    this.timer = setInterval(() => {
      void this.dispatchPending(DISPATCH_BATCH_SIZE).catch((error: unknown) => {
        const message = error instanceof Error ? error.message : String(error);
        this.logger.error(
          `Outbox dispatch failed: ${message}`,
          error instanceof Error ? error.stack : undefined,
        );
      });
    }, DISPATCH_INTERVAL_MS);
  }

  onModuleDestroy(): void {
    if (this.timer) {
      clearInterval(this.timer);
    }
  }

  async enqueueInTx(
    em: EntityManager,
    run: Run,
    job: RunJobEnvelope,
    dedupKey: string,
  ): Promise<JobOutbox> {
    const payloadHash = hashPayload(job);
    const existing = await em.findOne(JobOutbox, {
      where: { run_id: run.id, dedup_key: dedupKey },
    });
    if (existing) {
      if (existing.payload_hash !== payloadHash) {
        throw new Error(
          `Outbox dedup conflict for run ${run.id} key ${dedupKey}`,
        );
      }
      return existing;
    }

    const row = em.create(JobOutbox, {
      id: job.jobId,
      run_id: run.id,
      job_type: job.type,
      dedup_key: dedupKey,
      payload: job,
      payload_hash: payloadHash,
      status: 'pending',
      publish_attempts: 0,
      available_at: new Date(),
      published_at: null,
      last_error: null,
    });
    return em.save(JobOutbox, row);
  }

  async dispatchPending(batchSize: number): Promise<number> {
    const now = new Date();
    const rows = await this.outboxRepo.find({
      where: {
        status: 'pending',
        available_at: LessThanOrEqual(now),
      },
      order: { created_at: 'ASC' },
      take: batchSize,
    });

    let published = 0;
    for (const row of rows) {
      try {
        await this.redis.xaddJobs(JSON.stringify(row.payload));
        const result = await this.outboxRepo.update(
          { id: row.id, status: 'pending' },
          {
            status: 'published',
            published_at: new Date(),
            last_error: null,
          },
        );
        if (result.affected === 1) {
          published += 1;
        }
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        const attempts = row.publish_attempts + 1;
        const backoffMs = OUTBOX_BASE_BACKOFF_MS * 2 ** Math.min(attempts, 8);
        const nextStatus =
          attempts >= OUTBOX_MAX_ATTEMPTS ? 'failed' : 'pending';
        await this.outboxRepo.update(row.id, {
          publish_attempts: attempts,
          last_error: message,
          status: nextStatus,
          available_at: new Date(Date.now() + backoffMs),
        });
        this.logger.error(
          `Failed publishing outbox ${row.id} for run ${row.run_id}: ${message}`,
        );
      }
    }
    return published;
  }

  buildStartJob(run: Run, traceId: string): RunJobEnvelope {
    return {
      schemaVersion: '1.0',
      jobId: newUuidV7(),
      type: 'start',
      runId: run.id,
      workflowVersionId: run.workflow_version_id,
      resolvedSpec: run.resolved_spec,
      inputs: run.inputs,
      traceId,
      enqueuedAt: new Date().toISOString(),
    };
  }

  buildResumeJob(
    runId: string,
    workflowVersionId: string,
    traceId: string,
    decision: RunJobEnvelope['decision'],
  ): RunJobEnvelope {
    return {
      schemaVersion: '1.0',
      jobId: newUuidV7(),
      type: 'resume',
      runId,
      workflowVersionId,
      decision,
      traceId,
      enqueuedAt: new Date().toISOString(),
    };
  }

  buildCancelJob(run: Run, traceId: string): RunJobEnvelope {
    return {
      schemaVersion: '1.0',
      jobId: newUuidV7(),
      type: 'cancel',
      runId: run.id,
      traceId,
      enqueuedAt: new Date().toISOString(),
    };
  }
}
