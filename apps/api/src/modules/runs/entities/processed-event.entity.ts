import {
  Column,
  CreateDateColumn,
  Entity,
  PrimaryColumn,
  Unique,
} from 'typeorm';
import { APP_SCHEMA } from '../runs.constants';

@Entity({ schema: APP_SCHEMA, name: 'processed_events' })
@Unique('processed_events_inbox_uq', ['event_inbox_id'])
export class ProcessedEvent {
  @PrimaryColumn('uuid')
  id!: string;

  @Column({ name: 'event_inbox_id', type: 'uuid' })
  event_inbox_id!: string;

  @Column({ name: 'run_id', type: 'uuid' })
  run_id!: string;

  @CreateDateColumn({ name: 'processed_at', type: 'timestamptz' })
  processed_at!: Date;
}
