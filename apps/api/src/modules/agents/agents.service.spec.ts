import { Test, TestingModule } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { DataSource, EntityManager, Repository } from 'typeorm';
import { WorkspacesService } from '../workspaces/workspaces.service';
import { ProblemDetailsException } from '../workspaces/exceptions/problem.exception';
import { AgentVersionsService } from './agent-versions.service';
import { AgentsService } from './agents.service';
import { Agent } from './entities/agent.entity';

describe('AgentsService', () => {
  let service: AgentsService;
  let agentRepository: jest.Mocked<Repository<Agent>>;
  let agentVersionsService: jest.Mocked<AgentVersionsService>;
  let workspacesService: jest.Mocked<WorkspacesService>;
  let dataSource: { manager: EntityManager; transaction: jest.Mock };

  beforeEach(async () => {
    agentVersionsService = {
      createVersionInTransaction: jest.fn(),
      createVersion: jest.fn(),
      listVersions: jest.fn(),
      getVersionByNumber: jest.fn(),
      loadCurrentVersionWithTools: jest.fn(),
    } as unknown as jest.Mocked<AgentVersionsService>;

    workspacesService = {
      resolveDefaultWorkspaceId: jest.fn().mockResolvedValue('ws-1'),
    } as unknown as jest.Mocked<WorkspacesService>;

    dataSource = {
      manager: {
        findOne: jest.fn(),
        createQueryBuilder: jest.fn(),
      } as unknown as EntityManager,
      transaction: jest.fn(),
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        AgentsService,
        {
          provide: getRepositoryToken(Agent),
          useValue: {
            createQueryBuilder: jest.fn(),
            save: jest.fn(),
          },
        },
        { provide: AgentVersionsService, useValue: agentVersionsService },
        { provide: WorkspacesService, useValue: workspacesService },
        { provide: DataSource, useValue: dataSource },
      ],
    }).compile();

    service = module.get(AgentsService);
    agentRepository = module.get(getRepositoryToken(Agent));
  });

  it('creates an agent and initial version in one transaction path', async () => {
    const manager = {
      create: jest.fn((_entity, payload) => payload),
      save: jest.fn().mockImplementation(async (_entity, payload) => payload),
      findOne: jest.fn().mockResolvedValue({
        id: 'a1',
        workspaceId: 'ws-1',
        name: 'PM',
        description: null,
        currentVersionId: 'v1',
        versionCount: 1,
        createdAt: new Date(),
        updatedAt: new Date(),
        deletedAt: null,
      }),
      find: jest.fn().mockResolvedValue([]),
      createQueryBuilder: jest.fn(() => ({
        where: jest.fn().mockReturnThis(),
        andWhere: jest.fn().mockReturnThis(),
        getOne: jest.fn().mockResolvedValue(null),
      })),
    } as unknown as EntityManager;

    agentVersionsService.createVersionInTransaction.mockResolvedValue({
      id: 'v1',
      agentId: 'a1',
      versionNumber: 1,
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
      createdAt: new Date(),
      createdBy: null,
    });

    const result = await service.createInTransaction(manager, 'ws-1', {
      name: 'PM',
      role: 'pm',
      goal: 'g',
      systemPrompt: 'p',
      modelProvider: 'fake',
      modelId: 'fake',
      temperature: 0.5,
      memoryType: 'none',
    });

    expect(result.id).toBe('a1');
    expect(result.currentVersion?.id).toBe('v1');
    expect(agentVersionsService.createVersionInTransaction).toHaveBeenCalled();
  });

  it('throws when an active agent is missing', async () => {
    (dataSource.manager.findOne as jest.Mock).mockResolvedValue(null);

    await expect(service.findOne('missing')).rejects.toBeInstanceOf(
      ProblemDetailsException,
    );
  });

  it('soft deletes an active agent', async () => {
    const agent = {
      id: 'a1',
      deletedAt: null,
    } as Agent;

    jest.spyOn(service, 'requireActiveAgent').mockResolvedValue(agent);
    agentRepository.save.mockResolvedValue({
      ...agent,
      deletedAt: new Date(),
    });

    await service.softDelete('a1');
    expect(agent.deletedAt).toBeInstanceOf(Date);
    expect(agentRepository.save).toHaveBeenCalledWith(agent);
  });
});
