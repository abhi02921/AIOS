import type { JsonObject } from '@aios/shared';
import {
  Column,
  Entity,
  JoinColumn,
  ManyToOne,
  PrimaryColumn,
  Unique,
} from 'typeorm';
import { AgentVersion } from './agent-version.entity';

@Entity({ schema: 'app', name: 'agent_version_tools' })
@Unique('agent_version_tools_version_tool_unique', ['agentVersionId', 'toolId'])
export class AgentVersionTool {
  @PrimaryColumn({ type: 'uuid', name: 'id' })
  id!: string;

  @Column({ type: 'uuid', name: 'agent_version_id' })
  agentVersionId!: string;

  @Column({ type: 'uuid', name: 'tool_id' })
  toolId!: string;

  @Column({ type: 'jsonb', name: 'config', default: () => "'{}'" })
  config!: JsonObject;

  @ManyToOne(() => AgentVersion, (version) => version.tools, {
    onDelete: 'CASCADE',
  })
  @JoinColumn({ name: 'agent_version_id', referencedColumnName: 'id' })
  agentVersion?: AgentVersion;
}
