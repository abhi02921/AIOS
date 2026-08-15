import type { JsonSchema, ToolKind } from '@aios/shared';
import {
  Column,
  CreateDateColumn,
  Entity,
  JoinColumn,
  ManyToOne,
  PrimaryColumn,
} from 'typeorm';
import { Connector } from '../../connectors/entities/connector.entity';
import { APP_SCHEMA } from '../constants/tools.constants';

@Entity({ schema: APP_SCHEMA, name: 'tools' })
export class Tool {
  @PrimaryColumn({ type: 'uuid', name: 'id' })
  id!: string;

  @Column({ type: 'varchar', name: 'key', unique: true })
  key!: string;

  @Column({ type: 'varchar', name: 'name' })
  name!: string;

  @Column({ type: 'text', name: 'description', nullable: true })
  description!: string | null;

  @Column({
    type: 'enum',
    enum: ['builtin', 'http', 'mcp'],
    enumName: 'tool_kind',
    name: 'kind',
  })
  kind!: ToolKind;

  @Column({ type: 'uuid', name: 'connector_id', nullable: true })
  connectorId!: string | null;

  @ManyToOne(() => Connector, { onDelete: 'SET NULL', nullable: true })
  @JoinColumn({ name: 'connector_id', referencedColumnName: 'id' })
  connector?: Connector | null;

  @Column({ type: 'jsonb', name: 'config_schema' })
  configSchema!: JsonSchema;

  @CreateDateColumn({ type: 'timestamptz', name: 'created_at' })
  createdAt!: Date;
}
