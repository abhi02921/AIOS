import {
  Column,
  CreateDateColumn,
  Entity,
  PrimaryColumn,
  Unique,
  UpdateDateColumn,
} from 'typeorm';
import type { RunJobEnvelope } from '@aios/shared';
import { APP_SCHEMA } from '../runs.constants';

@Entity({ schema: APP_SCHEMA, name: 'job_outbox' })
@Unique('job_outbox_run_dedup_uq', ['run_id', 'dedup_key'])
export class JobOutbox {
  @PrimaryColumn('uuid')
  id!: string;

  @Column({ name: 'run_id', type: 'uuid' })
  run_id!: string;

  @Column({
    name: 'job_type',
    type: 'enum',
    enum: ['start', 'resume', 'cancel'],
    enumName: 'job_type',
  })
  job_type!: string;

  @Column({ name: 'dedup_key', type: 'varchar' })
  dedup_key!: string;

  @Column({ name: 'payload', type: 'jsonb' })
  payload!: RunJobEnvelope;

  @Column({ name: 'payload_hash', type: 'varchar' })
  payload_hash!: string;

  @Column({
    name: 'status',
    type: 'enum',
    enum: ['pending', 'published', 'failed'],
    enumName: 'outbox_status',
  })
  status!: string;

  @Column({ name: 'publish_attempts', type: 'int', default: 0 })
  publish_attempts!: number;

  @Column({ name: 'available_at', type: 'timestamptz' })
  available_at!: Date;

  @Column({ name: 'published_at', type: 'timestamptz', nullable: true })
  published_at!: Date | null;

  @Column({ name: 'last_error', type: 'text', nullable: true })
  last_error!: string | null;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  created_at!: Date;

  @UpdateDateColumn({ name: 'updated_at', type: 'timestamptz' })
  updated_at!: Date;
}
