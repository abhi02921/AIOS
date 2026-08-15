import { Injectable } from '@nestjs/common';
import {
  DataSource,
  EntitySubscriberInterface,
  EventSubscriber,
  InsertEvent,
} from 'typeorm';
import { Workflow } from './entities/workflow.entity';
import { WorkflowVersion } from './entities/workflow-version.entity';

@Injectable()
@EventSubscriber()
export class WorkflowVersionSubscriber implements EntitySubscriberInterface<WorkflowVersion> {
  constructor(dataSource: DataSource) {
    if (!dataSource.subscribers.includes(this)) {
      dataSource.subscribers.push(this);
    }
  }

  listenTo() {
    return WorkflowVersion;
  }

  async afterInsert(event: InsertEvent<WorkflowVersion>): Promise<void> {
    const version = event.entity;
    const manager = event.manager;

    await manager.query(`SELECT pg_advisory_xact_lock(hashtext($1))`, [
      `workflows:${version.workflowId}`,
    ]);

    const result = await manager
      .createQueryBuilder(WorkflowVersion, 'wv')
      .select('COUNT(*)', 'count')
      .where('wv.workflow_id = :workflowId', { workflowId: version.workflowId })
      .getRawOne<{ count: string }>();

    const versionCount = Number(result?.count ?? 0);
    if (!Number.isFinite(versionCount) || versionCount < 1) {
      throw new Error(
        `WorkflowVersionSubscriber failed to recompute version_count for workflow ${version.workflowId}`,
      );
    }

    await manager.update(
      Workflow,
      { id: version.workflowId },
      {
        currentVersionId: version.id,
        versionCount,
      },
    );
  }
}
