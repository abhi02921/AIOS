jest.mock(
  '@aios/shared',
  () => ({
    GRAPH_SPEC_SCHEMA_VERSION: '1.0',
    NodeType: {
      TRIGGER: 'trigger',
      AGENT: 'agent',
      TEAM: 'team',
      TOOL: 'tool',
    },
    validateGraphSpec: jest.fn(() => ({ valid: true, errors: [] })),
  }),
  { virtual: true },
);

jest.mock('./graph-validator.service', () => ({
  GraphValidatorService: class GraphValidatorService {
    validate = jest.fn();
    validateOrThrow = jest.fn();
    resolveExistingReferences = jest.fn();
    listUnresolvedReferences = jest.fn();
    collectReferenceIds = jest.fn();
  },
}));

jest.mock('../runs/resolved-spec.builder', () => ({
  findTriggerNode: (graphSpec: { nodes: Array<{ type: string }> }) =>
    graphSpec.nodes.find((node) => node.type === 'trigger'),
}));

import { Test, TestingModule } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { WorkspacesService } from '../workspaces/workspaces.service';
import { ProblemDetailsException } from '../workspaces/exceptions/problem.exception';
import { GraphValidatorService } from './graph-validator.service';
import { Workflow } from './entities/workflow.entity';
import { WorkflowVersion } from './entities/workflow-version.entity';
import { WorkflowsService } from './workflows.service';

describe('WorkflowsService', () => {
  let service: WorkflowsService;
  let dataSource: { transaction: jest.Mock; manager: object };

  beforeEach(async () => {
    dataSource = {
      manager: {},
      transaction: jest.fn(async (fn) => fn(dataSource.manager)),
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        WorkflowsService,
        {
          provide: getRepositoryToken(Workflow),
          useValue: {
            createQueryBuilder: jest.fn(),
            findOne: jest.fn(),
            save: jest.fn(),
          },
        },
        {
          provide: getRepositoryToken(WorkflowVersion),
          useValue: {
            find: jest.fn(),
            findOne: jest.fn(),
          },
        },
        {
          provide: GraphValidatorService,
          useValue: {
            validateOrThrow: jest.fn(),
            validate: jest.fn(),
            resolveExistingReferences: jest.fn(),
            listUnresolvedReferences: jest.fn(),
            collectReferenceIds: jest.fn(),
          },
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

    service = module.get(WorkflowsService);
  });

  it('creates an initial version when graphSpec is provided', async () => {
    jest.spyOn(service, 'createWithInitialVersionInTransaction').mockResolvedValue({
      workflowId: 'wf_new',
      versionId: 'wv_new',
    });
    jest.spyOn(service, 'findOne').mockResolvedValue({
      id: 'wf_new',
      name: 'AI wf',
    } as never);

    const result = await service.create({
      name: 'AI wf',
      graphSpec: {
        schemaVersion: '1.0',
        meta: { name: 'AI wf' },
        nodes: [],
        edges: [],
      },
    });

    expect(dataSource.transaction).toHaveBeenCalled();
    expect(result).toMatchObject({ id: 'wf_new' });
  });

  it('rejects version save on optimistic conflict', async () => {
    jest.spyOn(service, 'requireActiveWorkflow').mockResolvedValue({
      id: 'wf_1',
      workspaceId: 'ws_1',
      name: 'Demo',
      description: null,
      currentVersionId: 'wv_1',
      versionCount: 2,
      runCount: 0,
      createdAt: new Date(),
      updatedAt: new Date(),
      deletedAt: null,
    });

    await expect(
      service.createVersion('wf_1', {
        baseVersionNumber: 1,
        graphSpec: {
          schemaVersion: '1.0',
          meta: { name: 'Demo' },
          nodes: [],
          edges: [],
        },
      }),
    ).rejects.toBeInstanceOf(ProblemDetailsException);
  });

  it('extracts trigger schema from current workflow version', async () => {
    jest.spyOn(service, 'requireActiveWorkflow').mockResolvedValue({
      id: 'wf_1',
      workspaceId: 'ws_1',
      name: 'Demo',
      description: 'desc',
      currentVersionId: 'wv_1',
      versionCount: 1,
      runCount: 0,
      createdAt: new Date(),
      updatedAt: new Date(),
      deletedAt: null,
    });

    const versionRepository = service['workflowVersionRepository'];
    jest.spyOn(versionRepository, 'findOne').mockResolvedValue({
      id: 'wv_1',
      workflowId: 'wf_1',
      versionNumber: 1,
      schemaVersion: '1.0',
      graphSpec: {
        schemaVersion: '1.0',
        meta: { name: 'Demo' },
        nodes: [
          {
            id: 'n_trigger',
            type: 'trigger',
            position: { x: 0, y: 0 },
            properties: {
              triggerType: 'manual',
              inputSchema: {
                type: 'object',
                properties: { task: { type: 'string' } },
              },
            },
          },
        ],
        edges: [],
      },
      createdAt: new Date(),
      createdBy: null,
    });

    await expect(service.getTriggerSchema('wf_1')).resolves.toEqual({
      workflowId: 'wf_1',
      name: 'Demo',
      description: 'desc',
      schemaVersion: '1.0',
      inputSchema: {
        type: 'object',
        properties: { task: { type: 'string' } },
      },
    });
  });

  it('remaps template keys in graph specs', () => {
    const remapped = service.remapGraphSpecReferences(
      {
        schemaVersion: '1.0',
        meta: { name: 'Demo' },
        nodes: [
          {
            id: 'n_agent',
            type: 'agent',
            position: { x: 0, y: 0 },
            properties: {
              agentRef: { agentId: 'pm', version: 'current' },
            },
          },
        ],
        edges: [],
      },
      new Map([['pm', 'a_pm']]),
      new Map(),
    );

    expect(remapped.nodes[0]).toMatchObject({
      properties: {
        agentRef: { agentId: 'a_pm', version: 'current' },
      },
    });
  });
});
