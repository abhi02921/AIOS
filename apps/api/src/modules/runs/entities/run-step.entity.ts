import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  PrimaryColumn,
  Unique,
  UpdateDateColumn,
} from 'typeorm';
import type { JsonValue } from '@aios/shared';
import { APP_SCHEMA } from '../runs.constants';

@Entity({ schema: APP_SCHEMA, name: 'run_steps' })
@Unique('run_steps_run_node_attempt_uq', ['run_id', 'node_id', 'attempt'])
@Index('run_steps_id_run_uq', ['id', 'run_id'], { unique: true })
export class RunStep {
  @PrimaryColumn('uuid')
  id!: string;

  @Column({ name: 'run_id', type: 'uuid' })
  run_id!: string;

  @Column({ name: 'node_id', type: 'varchar' })
  node_id!: string;

  @Column({
    name: 'node_type',
    type: 'enum',
    enum: [
      'trigger',
      'agent',
      'team',
      'decision',
      'loop',
      'parallel',
      'human_approval',
      'tool',
    ],
    enumName: 'node_type',
  })
  node_type!: string;

  @Column({ name: 'name', type: 'varchar' })
  name!: string;

  @Column({
    name: 'status',
    type: 'enum',
    enum: [
      'pending',
      'running',
      'succeeded',
      'failed',
      'skipped',
      'awaiting_approval',
      'canceled',
    ],
    enumName: 'step_status',
  })
  status!: string;

  @Column({ name: 'attempt', type: 'int', default: 1 })
  attempt!: number;

  @Column({ name: 'parent_step_id', type: 'uuid', nullable: true })
  parent_step_id!: string | null;

  @Column({ name: 'span_id', type: 'varchar', nullable: true })
  span_id!: string | null;

  @Column({ name: 'input', type: 'jsonb', nullable: true })
  input!: JsonValue | null;

  @Column({ name: 'output', type: 'jsonb', nullable: true })
  output!: JsonValue | null;

  @Column({ name: 'tokens', type: 'int', default: 0 })
  tokens!: number;

  @Column({
    name: 'cost_usd',
    type: 'numeric',
    precision: 12,
    scale: 4,
    default: 0,
  })
  cost_usd!: string;

  @Column({ name: 'latency_ms', type: 'int', nullable: true })
  latency_ms!: number | null;

  @Column({ name: 'error', type: 'jsonb', nullable: true })
  error!: JsonValue | null;

  @Column({ name: 'started_at', type: 'timestamptz', nullable: true })
  started_at!: Date | null;

  @Column({ name: 'finished_at', type: 'timestamptz', nullable: true })
  finished_at!: Date | null;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  created_at!: Date;

  @UpdateDateColumn({ name: 'updated_at', type: 'timestamptz' })
  updated_at!: Date;
}
