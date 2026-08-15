import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  PrimaryColumn,
  Unique,
} from 'typeorm';
import type { JsonObject } from '@aios/shared';
import { APP_SCHEMA } from '../runs.constants';

@Entity({ schema: APP_SCHEMA, name: 'event_inbox' })
@Unique('event_inbox_run_sequence_uq', ['run_id', 'sequence_no'])
@Index('event_inbox_run_id_uq', ['run_id', 'id'], { unique: true })
export class EventInbox {
  @PrimaryColumn('uuid')
  id!: string;

  @Column({ name: 'run_id', type: 'uuid' })
  run_id!: string;

  @Column({ name: 'sequence_no', type: 'bigint' })
  sequence_no!: string;

  @Column({ name: 'event_type', type: 'varchar' })
  event_type!: string;

  @Column({ name: 'payload', type: 'jsonb' })
  payload!: JsonObject;

  @CreateDateColumn({ name: 'received_at', type: 'timestamptz' })
  received_at!: Date;
}
