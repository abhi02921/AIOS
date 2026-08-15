import {
  ConnectorAuthType,
  ConnectorConnectionStatus,
  ConnectorKind,
  ToolKind,
  type JsonObject,
  type JsonSchema,
} from '@aios/shared';
import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import type { AppConfiguration } from '../../config/configuration.factory';
import { generateUuidV7 } from '../workspaces/utils/uuid.util';
import {
  conflictProblem,
  notFoundProblem,
  validationProblem,
} from '../workspaces/exceptions/problem.exception';
import { WorkspacesService } from '../workspaces/workspaces.service';
import { Tool } from '../tools/entities/tool.entity';
import { ConnectorConnection } from './entities/connector-connection.entity';
import { Connector } from './entities/connector.entity';
import { McpHttpClient } from './mcp-http.client';
import { decryptSecret, encryptSecret } from './utils/token-cipher.util';
import {
  ConnectConnectorDto,
  CreateConnectorDto,
  UpdateConnectorDto,
} from './dto/connector.dto';

@Injectable()
export class ConnectorsService {
  constructor(
    @InjectRepository(Connector)
    private readonly connectorRepository: Repository<Connector>,
    @InjectRepository(ConnectorConnection)
    private readonly connectionRepository: Repository<ConnectorConnection>,
    @InjectRepository(Tool)
    private readonly toolRepository: Repository<Tool>,
    private readonly workspacesService: WorkspacesService,
    private readonly mcpClient: McpHttpClient,
    private readonly configService: ConfigService<AppConfiguration>,
  ) {}

  async listCatalog() {
    const items = await this.connectorRepository.find({ order: { name: 'ASC' } });
    return { items: items.map((connector) => this.toConnectorResponse(connector)) };
  }

  async createCustom(dto: CreateConnectorDto) {
    const existing = await this.connectorRepository.findOne({ where: { key: dto.key } });
    if (existing) {
      throw conflictProblem(`A connector with key "${dto.key}" already exists`);
    }
    const connector = this.connectorRepository.create({
      id: generateUuidV7(),
      key: dto.key,
      name: dto.name,
      description: dto.description ?? null,
      kind: ConnectorKind.MCP,
      authType: dto.authType ?? ConnectorAuthType.BEARER,
      mcpUrl: dto.mcpUrl ?? null,
      oauthConfig: {},
      configSchema: {},
      isSeed: false,
    });
    const saved = await this.connectorRepository.save(connector);
    return this.toConnectorResponse(saved);
  }

  async update(id: string, dto: UpdateConnectorDto) {
    const connector = await this.requireConnector(id);
    if (connector.isSeed && dto.mcpUrl !== undefined) {
      throw validationProblem('Seeded connectors cannot change MCP URL');
    }
    if (dto.name) connector.name = dto.name;
    if (dto.description !== undefined) connector.description = dto.description;
    if (dto.mcpUrl !== undefined) connector.mcpUrl = dto.mcpUrl;
    return this.toConnectorResponse(await this.connectorRepository.save(connector));
  }

  async remove(id: string) {
    const connector = await this.requireConnector(id);
    if (connector.isSeed) {
      throw validationProblem('Seeded connectors cannot be deleted');
    }
    const connections = await this.connectionRepository.count({
      where: { connectorId: id },
    });
    if (connections > 0) {
      throw conflictProblem('Disconnect all connections before deleting this connector');
    }
    await this.connectorRepository.delete(id);
    return { deleted: true };
  }

  async listConnections() {
    const items = await this.connectionRepository.find({
      relations: { connector: true },
      order: { createdAt: 'DESC' },
    });
    return { items: items.map((row) => this.toConnectionResponse(row)) };
  }

  async connect(connectorId: string, dto: ConnectConnectorDto) {
    const connector = await this.requireConnector(connectorId);
    const workspaceId = await this.workspacesService.resolveDefaultWorkspaceId();
    const displayName = dto.displayName?.trim() || connector.name;
    const mcpUrl = dto.mcpUrl ?? connector.mcpUrl;

    if (connector.authType === ConnectorAuthType.OAUTH2 && !dto.token) {
      const authorizeUrl = this.buildAuthorizeUrl(connector);
      const connection = await this.connectionRepository.save(
        this.connectionRepository.create({
          id: generateUuidV7(),
          workspaceId,
          connectorId: connector.id,
          status: ConnectorConnectionStatus.PENDING,
          displayName,
          mcpUrlOverride: dto.mcpUrl ?? null,
          scopes: this.oauthScopes(connector),
          metadata: {},
        }),
      );
      const url = new URL(authorizeUrl);
      url.searchParams.set('state', connection.id);
      return {
        connectionId: connection.id,
        status: connection.status,
        authorizeUrl: url.toString(),
      };
    }

    if (!mcpUrl) {
      throw validationProblem('mcpUrl is required to connect this connector');
    }
    if (
      (connector.authType === ConnectorAuthType.BEARER ||
        connector.authType === ConnectorAuthType.OAUTH2) &&
      !dto.token
    ) {
      throw validationProblem('A bearer token is required');
    }

    const connection = await this.connectionRepository.save(
      this.connectionRepository.create({
        id: generateUuidV7(),
        workspaceId,
        connectorId: connector.id,
        status: ConnectorConnectionStatus.PENDING,
        displayName,
        mcpUrlOverride: dto.mcpUrl ?? null,
        accessTokenEnc: dto.token
          ? encryptSecret(dto.token, this.tokenKey())
          : null,
        scopes: [],
        metadata: {},
      }),
    );

    try {
      await this.discoverAndActivate(connection, connector, dto.token ?? null);
    } catch (error) {
      connection.status = ConnectorConnectionStatus.ERROR;
      connection.lastError = error instanceof Error ? error.message : String(error);
      await this.connectionRepository.save(connection);
      throw validationProblem(connection.lastError);
    }

    return this.toConnectionResponse(
      (await this.connectionRepository.findOne({
        where: { id: connection.id },
        relations: { connector: true },
      })) ?? connection,
    );
  }

  async completeOAuth(code: string | undefined, state: string | undefined, error?: string) {
    if (!state) {
      throw validationProblem('OAuth state is missing');
    }
    const connection = await this.connectionRepository.findOne({
      where: { id: state },
      relations: { connector: true },
    });
    if (!connection?.connector) {
      throw notFoundProblem('OAuth connection was not found');
    }
    if (error || !code) {
      connection.status = ConnectorConnectionStatus.ERROR;
      connection.lastError = error ?? 'Missing OAuth code';
      await this.connectionRepository.save(connection);
      throw validationProblem(connection.lastError);
    }

    const tokenSet = await this.exchangeOAuthCode(connection.connector, code);
    connection.accessTokenEnc = encryptSecret(tokenSet.accessToken, this.tokenKey());
    connection.refreshTokenEnc = tokenSet.refreshToken
      ? encryptSecret(tokenSet.refreshToken, this.tokenKey())
      : null;
    connection.expiresAt = tokenSet.expiresAt;
    connection.scopes = tokenSet.scopes;
    try {
      await this.discoverAndActivate(
        connection,
        connection.connector,
        tokenSet.accessToken,
      );
    } catch (discoverError) {
      connection.status = ConnectorConnectionStatus.ERROR;
      connection.lastError =
        discoverError instanceof Error ? discoverError.message : String(discoverError);
      await this.connectionRepository.save(connection);
      throw validationProblem(connection.lastError);
    }
    return this.toConnectionResponse(connection);
  }

  async disconnect(connectionId: string) {
    const connection = await this.connectionRepository.findOne({
      where: { id: connectionId },
    });
    if (!connection) {
      throw notFoundProblem(`Connection ${connectionId} was not found`);
    }
    await this.connectionRepository.remove(connection);
    return { deleted: true };
  }

  async requireConnectedForConnector(
    workspaceId: string,
    connectorId: string,
  ): Promise<ConnectorConnection> {
    const connection = await this.connectionRepository.findOne({
      where: {
        workspaceId,
        connectorId,
        status: ConnectorConnectionStatus.CONNECTED,
      },
      relations: { connector: true },
      order: { updatedAt: 'DESC' },
    });
    if (!connection) {
      throw validationProblem(
        `Connector ${connectorId} is disconnected; reconnect before running`,
      );
    }
    return connection;
  }

  decryptAccessToken(connection: ConnectorConnection): string | null {
    if (!connection.accessTokenEnc) return null;
    return decryptSecret(connection.accessTokenEnc, this.tokenKey());
  }

  private async discoverAndActivate(
    connection: ConnectorConnection,
    connector: Connector,
    accessToken: string | null,
  ): Promise<void> {
    const mcpUrl = connection.mcpUrlOverride ?? connector.mcpUrl;
    if (!mcpUrl) {
      throw new Error('Connector has no MCP URL');
    }
    const tools = await this.mcpClient.listTools(mcpUrl, accessToken);
    for (const tool of tools) {
      const key = `${connector.key}__${tool.name}`;
      const existing = await this.toolRepository.findOne({ where: { key } });
      const schema: JsonSchema = tool.inputSchema ?? { type: 'object' };
      if (existing) {
        existing.name = tool.name;
        existing.description = tool.description ?? existing.description;
        existing.configSchema = schema;
        existing.kind = ToolKind.MCP;
        existing.connectorId = connector.id;
        await this.toolRepository.save(existing);
        continue;
      }
      await this.toolRepository.save(
        this.toolRepository.create({
          id: generateUuidV7(),
          key,
          name: tool.name,
          description: tool.description ?? null,
          kind: ToolKind.MCP,
          connectorId: connector.id,
          configSchema: schema,
        }),
      );
    }
    connection.status = ConnectorConnectionStatus.CONNECTED;
    connection.lastError = null;
    await this.connectionRepository.save(connection);
  }

  private buildAuthorizeUrl(connector: Connector): string {
    const oauth = connector.oauthConfig;
    const authorizeUrl = String(oauth.authorizeUrl ?? '');
    const clientIdEnv = String(oauth.clientIdEnv ?? '');
    const clientId = clientIdEnv ? process.env[clientIdEnv] : undefined;
    if (!authorizeUrl || !clientId) {
      throw validationProblem(
        `OAuth is not configured for ${connector.key}. Set ${clientIdEnv} (and the matching secret) then retry.`,
      );
    }
    const redirectUri = this.redirectUri();
    const url = new URL(authorizeUrl);
    url.searchParams.set('client_id', clientId);
    url.searchParams.set('redirect_uri', redirectUri);
    url.searchParams.set('response_type', 'code');
    const scopes = this.oauthScopes(connector);
    if (scopes.length) url.searchParams.set('scope', scopes.join(' '));
    return url.toString();
  }

  private async exchangeOAuthCode(
    connector: Connector,
    code: string,
  ): Promise<{
    accessToken: string;
    refreshToken?: string;
    expiresAt: Date | null;
    scopes: string[];
  }> {
    const oauth = connector.oauthConfig;
    const tokenUrl = String(oauth.tokenUrl ?? '');
    const clientIdEnv = String(oauth.clientIdEnv ?? '');
    const clientSecretEnv = String(oauth.clientSecretEnv ?? '');
    const clientId = process.env[clientIdEnv];
    const clientSecret = process.env[clientSecretEnv];
    if (!tokenUrl || !clientId || !clientSecret) {
      throw validationProblem(`OAuth token exchange is not configured for ${connector.key}`);
    }
    const body = new URLSearchParams({
      grant_type: 'authorization_code',
      code,
      client_id: clientId,
      client_secret: clientSecret,
      redirect_uri: this.redirectUri(),
    });
    const response = await fetch(tokenUrl, {
      method: 'POST',
      headers: {
        Accept: 'application/json',
        'Content-Type': 'application/x-www-form-urlencoded',
      },
      body,
    });
    const payload = (await response.json()) as JsonObject;
    const accessToken = String(payload.access_token ?? '');
    if (!response.ok || !accessToken) {
      throw new Error(
        String(payload.error_description ?? payload.error ?? 'OAuth token exchange failed'),
      );
    }
    const expiresIn = Number(payload.expires_in);
    return {
      accessToken,
      refreshToken: payload.refresh_token ? String(payload.refresh_token) : undefined,
      expiresAt: Number.isFinite(expiresIn)
        ? new Date(Date.now() + expiresIn * 1000)
        : null,
      scopes: String(payload.scope ?? '')
        .split(/[ ,]+/)
        .filter(Boolean),
    };
  }

  private oauthScopes(connector: Connector): string[] {
    const scopes = connector.oauthConfig.scopes;
    return Array.isArray(scopes) ? scopes.map(String) : [];
  }

  private redirectUri(): string {
    return (
      this.configService.get('connectors.redirectUrl', { infer: true }) ??
      'http://localhost:3001/api/v1/connectors/oauth/callback'
    );
  }

  private tokenKey(): string {
    return (
      this.configService.get('connectors.tokenKey', { infer: true }) ??
      'local-dev-connector-token-key'
    );
  }

  private async requireConnector(id: string): Promise<Connector> {
    const connector = await this.connectorRepository.findOne({ where: { id } });
    if (!connector) {
      throw notFoundProblem(`Connector ${id} was not found`);
    }
    return connector;
  }

  private toConnectorResponse(connector: Connector) {
    return {
      id: connector.id,
      key: connector.key,
      name: connector.name,
      description: connector.description,
      kind: connector.kind,
      authType: connector.authType,
      mcpUrl: connector.mcpUrl,
      isSeed: connector.isSeed,
      createdAt: connector.createdAt.toISOString(),
    };
  }

  private toConnectionResponse(connection: ConnectorConnection) {
    return {
      id: connection.id,
      connectorId: connection.connectorId,
      connectorKey: connection.connector?.key ?? null,
      connectorName: connection.connector?.name ?? null,
      status: connection.status,
      displayName: connection.displayName,
      mcpUrl: connection.mcpUrlOverride ?? connection.connector?.mcpUrl ?? null,
      lastError: connection.lastError,
      createdAt: (connection.createdAt ?? new Date()).toISOString(),
      updatedAt: (connection.updatedAt ?? new Date()).toISOString(),
    };
  }
}
