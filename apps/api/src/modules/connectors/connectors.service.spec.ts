import { ConnectorAuthType, ConnectorKind } from '@aios/shared';
import { Test, TestingModule } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { ConfigService } from '@nestjs/config';
import { ConnectorsService } from './connectors.service';
import { Connector } from './entities/connector.entity';
import { ConnectorConnection } from './entities/connector-connection.entity';
import { Tool } from '../tools/entities/tool.entity';
import { McpHttpClient } from './mcp-http.client';
import { WorkspacesService } from '../workspaces/workspaces.service';
import { encryptSecret } from './utils/token-cipher.util';

describe('ConnectorsService', () => {
  let service: ConnectorsService;
  let connectorRepository: { find: jest.Mock; findOne: jest.Mock; create: jest.Mock; save: jest.Mock; delete: jest.Mock; count: jest.Mock };
  let connectionRepository: {
    find: jest.Mock;
    findOne: jest.Mock;
    create: jest.Mock;
    save: jest.Mock;
    remove: jest.Mock;
    count: jest.Mock;
  };
  let toolRepository: { findOne: jest.Mock; create: jest.Mock; save: jest.Mock };
  let mcpClient: { listTools: jest.Mock };

  const github: Connector = {
    id: 'c-github',
    key: 'github',
    name: 'GitHub',
    description: 'GitHub MCP',
    kind: ConnectorKind.MCP,
    authType: ConnectorAuthType.OAUTH2,
    mcpUrl: 'https://api.githubcopilot.com/mcp/',
    oauthConfig: {
      authorizeUrl: 'https://github.com/login/oauth/authorize',
      tokenUrl: 'https://github.com/login/oauth/access_token',
      scopes: ['repo'],
      clientIdEnv: 'GITHUB_OAUTH_CLIENT_ID',
      clientSecretEnv: 'GITHUB_OAUTH_CLIENT_SECRET',
    },
    configSchema: {},
    isSeed: true,
    createdAt: new Date('2026-01-01T00:00:00.000Z'),
  };

  beforeEach(async () => {
    connectorRepository = {
      find: jest.fn(),
      findOne: jest.fn(),
      create: jest.fn((_payload) => _payload),
      save: jest.fn(async (row) => row),
      delete: jest.fn(),
      count: jest.fn(),
    };
    connectionRepository = {
      find: jest.fn(),
      findOne: jest.fn(),
      create: jest.fn((payload) => payload),
      save: jest.fn(async (row) => row),
      remove: jest.fn(),
      count: jest.fn(),
    };
    toolRepository = {
      findOne: jest.fn().mockResolvedValue(null),
      create: jest.fn((payload) => payload),
      save: jest.fn(async (row) => row),
    };
    mcpClient = {
      listTools: jest.fn().mockResolvedValue([
        { name: 'list_issues', description: 'List issues', inputSchema: { type: 'object' } },
      ]),
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        ConnectorsService,
        { provide: getRepositoryToken(Connector), useValue: connectorRepository },
        {
          provide: getRepositoryToken(ConnectorConnection),
          useValue: connectionRepository,
        },
        { provide: getRepositoryToken(Tool), useValue: toolRepository },
        { provide: McpHttpClient, useValue: mcpClient },
        {
          provide: WorkspacesService,
          useValue: { resolveDefaultWorkspaceId: jest.fn().mockResolvedValue('ws-1') },
        },
        {
          provide: ConfigService,
          useValue: {
            get: jest.fn((key: string) => {
              if (key === 'connectors.tokenKey') return 'test-key';
              if (key === 'connectors.redirectUrl') {
                return 'http://localhost:3001/api/v1/connectors/oauth/callback';
              }
              return undefined;
            }),
          },
        },
      ],
    }).compile();

    service = module.get(ConnectorsService);
  });

  it('lists the connector catalog', async () => {
    connectorRepository.find.mockResolvedValue([github]);
    const result = await service.listCatalog();
    expect(result.items).toHaveLength(1);
    expect(result.items[0]?.key).toBe('github');
  });

  it('starts OAuth when client id is configured', async () => {
    process.env.GITHUB_OAUTH_CLIENT_ID = 'client';
    connectorRepository.findOne.mockResolvedValue(github);
    const result = await service.connect('c-github', {});
    expect('authorizeUrl' in result && result.authorizeUrl).toEqual(
      expect.stringContaining('github.com/login/oauth/authorize'),
    );
    expect(result.status).toBe('pending');
  });

  it('materializes MCP tools from a bearer connect', async () => {
    const custom: Connector = {
      ...github,
      id: 'c-custom',
      key: 'custom_mcp',
      authType: ConnectorAuthType.BEARER,
      isSeed: false,
      oauthConfig: {},
    };
    connectorRepository.findOne.mockResolvedValue(custom);
    await service.connect('c-custom', {
      token: 'secret-token',
      mcpUrl: 'https://mcp.example.com/mcp',
    });
    expect(mcpClient.listTools).toHaveBeenCalled();
    expect(toolRepository.save).toHaveBeenCalledWith(
      expect.objectContaining({ key: 'custom_mcp__list_issues', kind: 'mcp' }),
    );
  });

  it('completes OAuth and upserts tools', async () => {
    const pending = {
      id: 'conn-1',
      connectorId: github.id,
      connector: github,
      status: 'pending',
      displayName: 'GitHub',
      mcpUrlOverride: null,
      accessTokenEnc: null,
      refreshTokenEnc: null,
      expiresAt: null,
      scopes: [],
      metadata: {},
      lastError: null,
      workspaceId: 'ws-1',
      createdAt: new Date(),
      updatedAt: new Date(),
    };
    connectionRepository.findOne.mockResolvedValue(pending);
    process.env.GITHUB_OAUTH_CLIENT_ID = 'client';
    process.env.GITHUB_OAUTH_CLIENT_SECRET = 'secret';
    global.fetch = jest.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ access_token: 'gho_test', scope: 'repo' }),
    }) as unknown as typeof fetch;

    const result = await service.completeOAuth('code-1', 'conn-1');
    expect(result.status).toBe('connected');
    expect(toolRepository.save).toHaveBeenCalled();
  });

  it('decrypts stored access tokens', () => {
    const enc = encryptSecret('gho_live', 'test-key');
    expect(
      service.decryptAccessToken({
        accessTokenEnc: enc,
      } as ConnectorConnection),
    ).toBe('gho_live');
  });
});
