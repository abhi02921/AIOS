import { Injectable } from '@nestjs/common';
import {
  DataSource,
  EntitySubscriberInterface,
  EventSubscriber,
  UpdateEvent,
} from 'typeorm';
import { Run } from './entities/run.entity.js';
import { RUN_TERMINAL_STATUSES } from './runs.constants.js';

@Injectable()
@EventSubscriber()
export class RunSubscriber implements EntitySubscriberInterface<Run> {
  constructor(dataSource: DataSource) {
    if (!dataSource.subscribers.includes(this)) {
      dataSource.subscribers.push(this);
    }
  }

  listenTo() {
    return Run;
  }

  async afterUpdate(event: UpdateEvent<Run>): Promise<void> {
    const entity = event.entity as Run | undefined;
    const prev = event.databaseEntity as Run | undefined;
    if (!entity?.id || !prev) {
      return;
    }
    const becameTerminal =
      !RUN_TERMINAL_STATUSES.has(prev.status) &&
      RUN_TERMINAL_STATUSES.has(entity.status);
    if (!becameTerminal) {
      return;
    }
    await event.manager.query(`SELECT pg_advisory_xact_lock(hashtext($1))`, [
      `runs:${entity.id}`,
    ]);
    const startedAt = entity.started_at ?? prev.started_at;
    const finishedAt = entity.finished_at ?? new Date();
    const durationMs =
      startedAt != null ? finishedAt.getTime() - startedAt.getTime() : null;
    await event.manager.update(
      Run,
      { id: entity.id },
      { duration_ms: durationMs ?? entity.duration_ms },
    );
  }
}
