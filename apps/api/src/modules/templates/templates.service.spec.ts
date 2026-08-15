jest.mock('../workflows/workflows.service', () => ({
  WorkflowsService: class WorkflowsService {
    remapGraphSpecReferences = jest.fn();
    createWithInitialVersionInTransaction = jest.fn();
  },
}));

jest.mock('../agents/agents.service', () => ({
  AgentsService: class AgentsService {
    createInTransaction = jest.fn();
  },
}));

jest.mock('../teams/teams.service', () => ({
  TeamsService: class TeamsService {
    create = jest.fn();
    setMembers = jest.fn();
  },
}));

import { Test, TestingModule } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { DataSource, Repository } from 'typeorm';
import { AgentsService } from '../agents/agents.service';
import { TeamsService } from '../teams/teams.service';
import { WorkflowsService } from '../workflows/workflows.service';
import { WorkspacesService } from '../workspaces/workspaces.service';
import { Template } from './entities/template.entity';
import { TemplatesService } from './templates.service';

describe('TemplatesService', () => {
  let service: TemplatesService;
  let templateRepository: jest.Mocked<Repository<Template>>;
  let agentsService: jest.Mocked<Pick<AgentsService, 'createInTransaction'>>;
  let workflowsService: jest.Mocked<
    Pick<
      WorkflowsService,
      'createWithInitialVersionInTransaction' | 'remapGraphSpecReferences'
    >
  >;
  let dataSource: { transaction: jest.Mock; manager: object };

  const template = {
    id: 'tpl_1',
    name: 'SDLC',
    description: 'Example',
    category: 'Software Development',
    isSeed: true,
    bundle: {
      agents: [
        {
          key: 'pm',
          name: 'PM Agent',
          role: 'pm',
          goal: 'Scope',
          systemPrompt: 'You are PM',
          modelProvider: 'openai',
          modelId: 'gpt-4.1-mini',
          temperature: 0.2,
          memoryType: 'none',
        },
      ],
      workflow: {
        schemaVersion: '1.0',
        meta: { name: 'SDLC Workflow' },
        nodes: [
          {
            id: 'n_trigger',
            type: 'trigger',
            position: { x: 0, y: 0 },
            properties: {
              triggerType: 'manual',
              inputSchema: { type: 'object' },
            },
          },
          {
            id: 'n_pm',
            type: 'agent',
            position: { x: 100, y: 0 },
            properties: {
              agentRef: { agentId: 'pm', version: 'current' },
            },
          },
        ],
        edges: [{ id: 'e1', source: 'n_trigger', target: 'n_pm' }],
      },
    },
    createdAt: new Date(),
    updatedAt: new Date(),
    deletedAt: null,
  } as Template;

  beforeEach(async () => {
    dataSource = {
      manager: {},
      transaction: jest.fn(async (fn) => fn(dataSource.manager)),
    };

    agentsService = {
      createInTransaction: jest.fn().mockResolvedValue({ id: 'a_pm' }),
    };
    workflowsService = {
      remapGraphSpecReferences: jest
        .fn()
        .mockReturnValue(template.bundle.workflow),
      createWithInitialVersionInTransaction: jest
        .fn()
        .mockResolvedValue({ workflowId: 'wf_1', versionId: 'wv_1' }),
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        TemplatesService,
        {
          provide: getRepositoryToken(Template),
          useValue: {
            createQueryBuilder: jest.fn(),
            findOne: jest.fn().mockResolvedValue(template),
          },
        },
        {
          provide: AgentsService,
          useValue: agentsService,
        },
        {
          provide: TeamsService,
          useValue: { create: jest.fn(), setMembers: jest.fn() },
        },
        {
          provide: WorkflowsService,
          useValue: workflowsService,
        },
        {
          provide: WorkspacesService,
          useValue: {
            resolveDefaultWorkspaceId: jest.fn().mockResolvedValue('ws_1'),
          },
        },
        {
          provide: DataSource,
          useValue: dataSource,
        },
      ],
    }).compile();

    service = module.get(TemplatesService);
    templateRepository = module.get(getRepositoryToken(Template));
  });

  it('instantiates a template into concrete agents and a workflow', async () => {
    await expect(service.instantiate('tpl_1')).resolves.toEqual({
      workflowId: 'wf_1',
    });

    expect(agentsService.createInTransaction).toHaveBeenCalled();
    expect(agentsService.createInTransaction).toHaveBeenCalledWith(
      dataSource.manager,
      'ws_1',
      expect.objectContaining({
        name: 'SDLC Workflow: PM Agent',
      }),
    );
    expect(workflowsService.remapGraphSpecReferences).toHaveBeenCalledWith(
      template.bundle.workflow,
      new Map([['pm', 'a_pm']]),
      new Map(),
    );
    expect(
      workflowsService.createWithInitialVersionInTransaction,
    ).toHaveBeenCalled();
    expect(templateRepository.findOne).toHaveBeenCalled();
  });
});
