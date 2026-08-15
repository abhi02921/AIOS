import { Injectable } from '@nestjs/common';
import {
  DataSource,
  EntitySubscriberInterface,
  EventSubscriber,
  InsertEvent,
  UpdateEvent,
} from 'typeorm';
import { RunStep } from './entities/run-step.entity.js';
import { Run } from './entities/run.entity.js';

@Injectable()
@EventSubscriber()
export class RunStepSubscriber implements EntitySubscriberInterface<RunStep> {
  constructor(dataSource: DataSource) {
    if (!dataSource.subscribers.includes(this)) {
      dataSource.subscribers.push(this);
    }
  }

  listenTo() {
    return RunStep;
  }

  private async recomputeTotals(
    event: InsertEvent<RunStep> | UpdateEvent<RunStep>,
    runId: string,
  ): Promise<void> {
    await event.manager.query(`SELECT pg_advisory_xact_lock(hashtext($1))`, [
      `runs:${runId}`,
    ]);
    const aggregate = await event.manager
      .createQueryBuilder(RunStep, 'step')
      .select('COALESCE(SUM(step.tokens), 0)', 'total_tokens')
      .addSelect('COALESCE(SUM(step.cost_usd), 0)', 'total_cost_usd')
      .where('step.run_id = :runId', { runId })
      .getRawOne<{ total_tokens: string; total_cost_usd: string }>();

    await event.manager.update(
      Run,
      { id: runId },
      {
        total_tokens: Number(aggregate?.total_tokens ?? 0),
        total_cost_usd: String(aggregate?.total_cost_usd ?? 0),
      },
    );
  }

  async afterInsert(event: InsertEvent<RunStep>): Promise<void> {
    if (!event.entity?.run_id) {
      return;
    }
    await this.recomputeTotals(event, event.entity.run_id);
  }

  async afterUpdate(event: UpdateEvent<RunStep>): Promise<void> {
    const entity = event.entity as RunStep | undefined;
    if (!entity?.run_id) {
      return;
    }
    await this.recomputeTotals(event, entity.run_id);
  }
}
