import { Test, TestingModule } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { EntityManager, Repository } from 'typeorm';
import { ToolsService } from '../tools/tools.service';
import { AgentVersionsService } from './agent-versions.service';
import { AgentVersion } from './entities/agent-version.entity';
import { AgentVersionTool } from './entities/agent-version-tool.entity';

describe('AgentVersionsService', () => {
  let service: AgentVersionsService;
  let versionRepository: jest.Mocked<Repository<AgentVersion>>;
  let toolRepository: jest.Mocked<Repository<AgentVersionTool>>;

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        AgentVersionsService,
        {
          provide: getRepositoryToken(AgentVersion),
          useValue: {
            find: jest.fn(),
            findOne: jest.fn(),
            manager: {
              transaction: jest.fn(),
            },
          },
        },
        {
          provide: getRepositoryToken(AgentVersionTool),
          useValue: {
            find: jest.fn(),
          },
        },
        {
          provide: ToolsService,
          useValue: {
            validateConfig: jest.fn().mockResolvedValue(undefined),
          },
        },
      ],
    }).compile();

    service = module.get(AgentVersionsService);
    versionRepository = module.get(getRepositoryToken(AgentVersion));
    toolRepository = module.get(getRepositoryToken(AgentVersionTool));
  });

  it('lists versions for an agent', async () => {
    versionRepository.find.mockResolvedValue([
      {
        id: 'v2',
        agentId: 'a1',
        versionNumber: 2,
        role: 'pm',
        goal: 'g',
        systemPrompt: 'p',
        modelProvider: 'fake',
        modelId: 'fake',
        temperature: '0.50',
        maxTokens: null,
        memoryType: 'none',
        retryMax: 0,
        retryBackoffMs: 0,
        timeoutSeconds: null,
        guardrails: {},
        createdAt: new Date('2026-01-02T00:00:00.000Z'),
        createdBy: null,
      },
    ]);

    const result = await service.listVersions('a1');
    expect(result).toHaveLength(1);
    expect(result[0]?.versionNumber).toBe(2);
  });

  it('creates a version inside a transaction manager', async () => {
    const savedVersion = {
      id: 'v1',
      agentId: 'a1',
      versionNumber: 1,
    } as AgentVersion;

    const manager = {
      query: jest.fn().mockResolvedValue(undefined),
      createQueryBuilder: jest.fn(() => ({
        select: jest.fn().mockReturnThis(),
        where: jest.fn().mockReturnThis(),
        getRawOne: jest.fn().mockResolvedValue({ max: '0' }),
      })),
      create: jest.fn((_entity, payload) => payload),
      save: jest.fn().mockResolvedValue(savedVersion),
      find: jest.fn(),
    } as unknown as EntityManager;

    const result = await service.createVersionInTransaction(manager, 'a1', {
      role: 'pm',
      goal: 'goal',
      systemPrompt: 'prompt',
      modelProvider: 'fake',
      modelId: 'fake',
      temperature: 0.5,
      memoryType: 'none',
    });

    expect(result).toBe(savedVersion);
    expect(manager.query).toHaveBeenCalledWith(
      `SELECT pg_advisory_xact_lock(hashtext($1))`,
      ['agents:a1'],
    );
    expect(toolRepository.find).not.toHaveBeenCalled();
  });

  it('rejects unknown tool ids when saving a version', async () => {
    const manager = {
      query: jest.fn().mockResolvedValue(undefined),
      createQueryBuilder: jest.fn(() => ({
        select: jest.fn().mockReturnThis(),
        where: jest.fn().mockReturnThis(),
        getRawOne: jest.fn().mockResolvedValue({ max: '0' }),
      })),
      create: jest.fn((_entity, payload) => payload),
      save: jest.fn().mockResolvedValue({ id: 'v1' }),
      findOne: jest.fn().mockResolvedValue(null),
    } as unknown as EntityManager;

    await expect(
      service.createVersionInTransaction(manager, 'a1', {
        role: 'pm',
        goal: 'goal',
        systemPrompt: 'prompt',
        modelProvider: 'fake',
        modelId: 'fake',
        temperature: 0.5,
        memoryType: 'none',
        tools: [{ toolId: 'missing-tool', config: {} }],
      }),
    ).rejects.toMatchObject({ response: { status: 422 } });
  });

  it('includes tools when listing versions', async () => {
    versionRepository.find.mockResolvedValue([
      {
        id: 'v2',
        agentId: 'a1',
        versionNumber: 2,
        role: 'pm',
        goal: 'g',
        systemPrompt: 'p',
        modelProvider: 'fake',
        modelId: 'fake',
        temperature: '0.50',
        maxTokens: null,
        memoryType: 'none',
        retryMax: 0,
        retryBackoffMs: 0,
        timeoutSeconds: null,
        guardrails: {},
        createdAt: new Date('2026-01-02T00:00:00.000Z'),
        createdBy: null,
        tools: [{ id: 'avt-1', agentVersionId: 'v2', toolId: 'tool-1', config: {} }],
      },
    ]);

    const result = await service.listVersions('a1');
    expect(result[0]?.tools).toEqual([
      { id: 'avt-1', toolId: 'tool-1', config: {} },
    ]);
  });
});
