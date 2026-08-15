import { Injectable } from '@nestjs/common';
import {
  DataSource,
  EntitySubscriberInterface,
  EventSubscriber,
  InsertEvent,
} from 'typeorm';
import { Run } from '../runs/entities/run.entity.js';

@Injectable()
@EventSubscriber()
export class WorkflowRunCountSubscriber implements EntitySubscriberInterface<Run> {
  constructor(dataSource: DataSource) {
    if (!dataSource.subscribers.includes(this)) {
      dataSource.subscribers.push(this);
    }
  }

  listenTo() {
    return Run;
  }

  async afterInsert(event: InsertEvent<Run>): Promise<void> {
    if (!event.entity?.workflow_id) {
      return;
    }

    await event.manager.query('SELECT pg_advisory_xact_lock(hashtext($1))', [
      `workflows:${event.entity.workflow_id}`,
    ]);
    await event.manager.query(
      `UPDATE app.workflows SET run_count = (
         SELECT COUNT(*)::int FROM app.runs WHERE workflow_id = $1
       ), updated_at = now()
       WHERE id = $1`,
      [event.entity.workflow_id],
    );
  }
}
