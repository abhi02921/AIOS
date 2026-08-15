import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  PrimaryColumn,
  UpdateDateColumn,
} from 'typeorm';
import type { JsonObject, JsonValue } from '@aios/shared';
import { APP_SCHEMA } from '../../runs/runs.constants';

@Entity({ schema: APP_SCHEMA, name: 'approval_requests' })
@Index('approval_requests_pending_step_idx', ['run_step_id'], {
  unique: true,
  where: `"status" = 'pending'`,
})
export class ApprovalRequest {
  @PrimaryColumn('uuid')
  id!: string;

  @Column({ name: 'run_id', type: 'uuid' })
  run_id!: string;

  @Column({ name: 'run_step_id', type: 'uuid' })
  run_step_id!: string;

  @Column({
    name: 'status',
    type: 'enum',
    enum: ['pending', 'approved', 'rejected', 'edited'],
    enumName: 'approval_status',
  })
  status!: string;

  @Column({ name: 'payload', type: 'jsonb' })
  payload!: JsonObject;

  @Column({ name: 'edited_payload', type: 'jsonb', nullable: true })
  edited_payload!: JsonValue | null;

  @Column({ name: 'decision_comment', type: 'text', nullable: true })
  decision_comment!: string | null;

  @Column({ name: 'decided_by', type: 'varchar', nullable: true })
  decided_by!: string | null;

  @Column({ name: 'requested_at', type: 'timestamptz' })
  requested_at!: Date;

  @Column({ name: 'decided_at', type: 'timestamptz', nullable: true })
  decided_at!: Date | null;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  created_at!: Date;

  @UpdateDateColumn({ name: 'updated_at', type: 'timestamptz' })
  updated_at!: Date;
}
