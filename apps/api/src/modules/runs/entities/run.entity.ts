import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  PrimaryColumn,
  UpdateDateColumn,
} from 'typeorm';
import type { JsonObject, ResolvedSpec } from '@aios/shared';
import { APP_SCHEMA } from '../runs.constants';

@Entity({ schema: APP_SCHEMA, name: 'runs' })
@Index(
  'runs_workspace_idempotency_key_idx',
  ['workspace_id', 'idempotency_key'],
  {
    unique: true,
    where: `"idempotency_key" IS NOT NULL`,
  },
)
export class Run {
  @PrimaryColumn('uuid')
  id!: string;

  @Column({ name: 'workspace_id', type: 'uuid' })
  workspace_id!: string;

  @Column({ name: 'workflow_id', type: 'uuid' })
  workflow_id!: string;

  @Column({ name: 'workflow_version_id', type: 'uuid' })
  workflow_version_id!: string;

  @Column({
    name: 'status',
    type: 'enum',
    enum: [
      'queued',
      'running',
      'awaiting_approval',
      'completed',
      'failed',
      'canceled',
      'halted_budget',
    ],
    enumName: 'run_status',
  })
  status!: string;

  @Column({
    name: 'trigger_type',
    type: 'enum',
    enum: ['manual', 'api'],
    enumName: 'trigger_type',
  })
  trigger_type!: string;

  @Column({ name: 'inputs', type: 'jsonb' })
  inputs!: JsonObject;

  @Column({ name: 'resolved_spec', type: 'jsonb' })
  resolved_spec!: ResolvedSpec;

  @Column({ name: 'guardrails_snapshot', type: 'jsonb' })
  guardrails_snapshot!: JsonObject;

  @Column({ name: 'trace_id', type: 'varchar' })
  trace_id!: string;

  @Column({ name: 'event_sequence', type: 'bigint', default: 0 })
  event_sequence!: string;

  @Column({ name: 'idempotency_key', type: 'varchar', nullable: true })
  idempotency_key!: string | null;

  @Column({ name: 'total_tokens', type: 'int', default: 0 })
  total_tokens!: number;

  @Column({
    name: 'total_cost_usd',
    type: 'numeric',
    precision: 12,
    scale: 4,
    default: 0,
  })
  total_cost_usd!: string;

  @Column({ name: 'duration_ms', type: 'int', nullable: true })
  duration_ms!: number | null;

  @Column({ name: 'error', type: 'jsonb', nullable: true })
  error!: JsonObject | null;

  @Column({ name: 'started_at', type: 'timestamptz', nullable: true })
  started_at!: Date | null;

  @Column({ name: 'finished_at', type: 'timestamptz', nullable: true })
  finished_at!: Date | null;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  created_at!: Date;

  @UpdateDateColumn({ name: 'updated_at', type: 'timestamptz' })
  updated_at!: Date;
}
