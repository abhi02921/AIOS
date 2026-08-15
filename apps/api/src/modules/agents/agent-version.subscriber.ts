import { Injectable } from '@nestjs/common';
import {
  DataSource,
  EntitySubscriberInterface,
  EventSubscriber,
  InsertEvent,
} from 'typeorm';
import { Agent } from './entities/agent.entity';
import { AgentVersion } from './entities/agent-version.entity';

@Injectable()
@EventSubscriber()
export class AgentVersionSubscriber implements EntitySubscriberInterface<AgentVersion> {
  constructor(dataSource: DataSource) {
    if (!dataSource.subscribers.includes(this)) {
      dataSource.subscribers.push(this);
    }
  }

  listenTo() {
    return AgentVersion;
  }

  async afterInsert(event: InsertEvent<AgentVersion>): Promise<void> {
    const version = event.entity;
    const manager = event.manager;

    await manager.query(`SELECT pg_advisory_xact_lock(hashtext($1))`, [
      `agents:${version.agentId}`,
    ]);

    const result = await manager
      .createQueryBuilder(AgentVersion, 'av')
      .select('COUNT(*)', 'count')
      .where('av.agentId = :agentId', { agentId: version.agentId })
      .getRawOne<{ count: string }>();

    const versionCount = Number(result?.count ?? 0);
    if (!Number.isFinite(versionCount) || versionCount < 1) {
      throw new Error(
        `AgentVersionSubscriber failed to recompute version_count for agent ${version.agentId}`,
      );
    }

    await manager.update(
      Agent,
      { id: version.agentId },
      {
        currentVersionId: version.id,
        versionCount,
      },
    );
  }
}
