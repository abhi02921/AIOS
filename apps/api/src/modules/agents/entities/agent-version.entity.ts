import type { Guardrails, MemoryType, ModelProvider } from '@aios/shared';
import {
  Column,
  CreateDateColumn,
  Entity,
  JoinColumn,
  ManyToOne,
  OneToMany,
  PrimaryColumn,
  Unique,
} from 'typeorm';
import { Agent } from './agent.entity';
import { AgentVersionTool } from './agent-version-tool.entity';

@Entity({ schema: 'app', name: 'agent_versions' })
@Unique('agent_versions_agent_version_number_unique', [
  'agentId',
  'versionNumber',
])
@Unique('agent_versions_id_agent_unique', ['id', 'agentId'])
export class AgentVersion {
  @PrimaryColumn({ type: 'uuid', name: 'id' })
  id!: string;

  @Column({ type: 'uuid', name: 'agent_id' })
  agentId!: string;

  @Column({ type: 'int', name: 'version_number' })
  versionNumber!: number;

  @Column({ type: 'varchar', name: 'role', nullable: true })
  role!: string | null;

  @Column({ type: 'text', name: 'goal', nullable: true })
  goal!: string | null;

  @Column({ type: 'text', name: 'system_prompt' })
  systemPrompt!: string;

  @Column({ type: 'varchar', name: 'model_provider' })
  modelProvider!: ModelProvider;

  @Column({ type: 'varchar', name: 'model_id' })
  modelId!: string;

  @Column({
    type: 'numeric',
    name: 'temperature',
    precision: 3,
    scale: 2,
    nullable: true,
  })
  temperature!: string | null;

  @Column({ type: 'int', name: 'max_tokens', nullable: true })
  maxTokens!: number | null;

  @Column({ type: 'varchar', name: 'memory_type' })
  memoryType!: MemoryType;

  @Column({ type: 'int', name: 'retry_max', default: 0 })
  retryMax!: number;

  @Column({ type: 'int', name: 'retry_backoff_ms', default: 0 })
  retryBackoffMs!: number;

  @Column({ type: 'int', name: 'timeout_seconds', nullable: true })
  timeoutSeconds!: number | null;

  @Column({ type: 'jsonb', name: 'guardrails', default: () => "'{}'" })
  guardrails!: Guardrails;

  @CreateDateColumn({ type: 'timestamptz', name: 'created_at' })
  createdAt!: Date;

  @Column({ type: 'varchar', name: 'created_by', nullable: true })
  createdBy!: string | null;

  @ManyToOne(() => Agent, (agent) => agent.versions, { onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'agent_id', referencedColumnName: 'id' })
  agent?: Agent;

  @OneToMany(() => AgentVersionTool, (tool) => tool.agentVersion)
  tools?: AgentVersionTool[];
}
