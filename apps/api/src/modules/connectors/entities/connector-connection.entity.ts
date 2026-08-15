import type { ConnectorConnectionStatus, JsonObject } from '@aios/shared';
import {
  Column,
  CreateDateColumn,
  Entity,
  JoinColumn,
  ManyToOne,
  PrimaryColumn,
  Unique,
  UpdateDateColumn,
} from 'typeorm';
import { Workspace } from '../../workspaces/entities/workspace.entity';
import { Connector } from './connector.entity';

@Entity({ schema: 'app', name: 'connector_connections' })
@Unique('connector_connections_workspace_connector_name_unique', [
  'workspaceId',
  'connectorId',
  'displayName',
])
export class ConnectorConnection {
  @PrimaryColumn({ type: 'uuid', name: 'id' })
  id!: string;

  @Column({ type: 'uuid', name: 'workspace_id' })
  workspaceId!: string;

  @Column({ type: 'uuid', name: 'connector_id' })
  connectorId!: string;

  @Column({
    type: 'enum',
    enum: ['pending', 'connected', 'error'],
    enumName: 'connector_connection_status',
    name: 'status',
  })
  status!: ConnectorConnectionStatus;

  @Column({ type: 'varchar', name: 'display_name' })
  displayName!: string;

  @Column({ type: 'varchar', name: 'mcp_url_override', nullable: true })
  mcpUrlOverride!: string | null;

  @Column({ type: 'text', name: 'access_token_enc', nullable: true })
  accessTokenEnc!: string | null;

  @Column({ type: 'text', name: 'refresh_token_enc', nullable: true })
  refreshTokenEnc!: string | null;

  @Column({ type: 'timestamptz', name: 'expires_at', nullable: true })
  expiresAt!: Date | null;

  @Column({ type: 'text', array: true, name: 'scopes', default: () => "'{}'" })
  scopes!: string[];

  @Column({ type: 'jsonb', name: 'metadata', default: () => "'{}'" })
  metadata!: JsonObject;

  @Column({ type: 'text', name: 'last_error', nullable: true })
  lastError!: string | null;

  @CreateDateColumn({ type: 'timestamptz', name: 'created_at' })
  createdAt!: Date;

  @UpdateDateColumn({ type: 'timestamptz', name: 'updated_at' })
  updatedAt!: Date;

  @ManyToOne(() => Workspace, { onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'workspace_id', referencedColumnName: 'id' })
  workspace?: Workspace;

  @ManyToOne(() => Connector, { onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'connector_id', referencedColumnName: 'id' })
  connector?: Connector;
}
