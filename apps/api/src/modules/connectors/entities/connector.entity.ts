import type {
  ConnectorAuthType,
  ConnectorKind,
  JsonObject,
  JsonSchema,
} from '@aios/shared';
import { Column, CreateDateColumn, Entity, PrimaryColumn } from 'typeorm';

@Entity({ schema: 'app', name: 'connectors' })
export class Connector {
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
    enum: ['mcp'],
    enumName: 'connector_kind',
    name: 'kind',
  })
  kind!: ConnectorKind;

  @Column({
    type: 'enum',
    enum: ['oauth2', 'bearer', 'none'],
    enumName: 'connector_auth_type',
    name: 'auth_type',
  })
  authType!: ConnectorAuthType;

  @Column({ type: 'varchar', name: 'mcp_url', nullable: true })
  mcpUrl!: string | null;

  @Column({ type: 'jsonb', name: 'oauth_config', default: () => "'{}'" })
  oauthConfig!: JsonObject;

  @Column({ type: 'jsonb', name: 'config_schema', default: () => "'{}'" })
  configSchema!: JsonSchema;

  @Column({ type: 'boolean', name: 'is_seed', default: false })
  isSeed!: boolean;

  @CreateDateColumn({ type: 'timestamptz', name: 'created_at' })
  createdAt!: Date;
}
