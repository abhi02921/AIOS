jest.mock(
  '@aios/shared',
  () => ({
    GRAPH_SPEC_SCHEMA_VERSION: '1.0',
    NodeType: {
      TRIGGER: 'trigger',
      AGENT: 'agent',
      TEAM: 'team',
      DECISION: 'decision',
      LOOP: 'loop',
      PARALLEL: 'parallel',
      HUMAN_APPROVAL: 'human_approval',
      TOOL: 'tool',
    },
  }),
  { virtual: true },
);

import { Test, TestingModule } from '@nestjs/testing';
import { AgentsService } from '../agents/agents.service';
import { ModelChatClient } from '../providers/model-chat.client';
import { ProvidersService } from '../providers/providers.service';
import { TeamsService } from '../teams/teams.service';
import { ToolsService } from '../tools/tools.service';
import { WorkspacesService } from '../workspaces/workspaces.service';
import { GraphValidatorService } from './graph-validator.service';
import {
  normalizeWorkflowDraft,
  parseWorkflowGeneratePayload,
  WorkflowGenerateService,
} from './workflow-generate.service';

const RESEARCHER_ID = '01900000-0000-7000-8000-000000000201';

const catalog = {
  agents: [
    {
      id: RESEARCHER_ID,
      name: 'Researcher',
      description: 'Gathers facts',
    },
  ],
  teams: [],
  tools: [{ id: '01900000-0000-7000-8000-000000000010', name: 'HTTP Request' }],
};

describe('parseWorkflowGeneratePayload', () => {
  it('reads a complete draft from JSON', () => {
    const parsed = parseWorkflowGeneratePayload(
      JSON.stringify({
        message: 'Ready to create.',
        canCreate: true,
        draft: {
          name: 'Triage',
          description: 'Routes inbound requests',
          graphSpec: { schemaVersion: '1.0', meta: { name: 'Triage' }, nodes: [], edges: [] },
        },
      }),
    );
    expect(parsed.canCreate).toBe(true);
    expect(parsed.draft?.name).toBe('Triage');
  });
});

describe('normalizeWorkflowDraft', () => {
  it('accepts a trigger to agent graph using catalog ids', () => {
    const draft = normalizeWorkflowDraft(
      {
        name: 'Research brief',
        graphSpec: {
          nodes: [
            {
              id: 'n_trigger',
              type: 'trigger',
              properties: {
                triggerType: 'manual',
                inputSchema: { type: 'object', properties: {} },
              },
            },
            {
              id: 'n_agent',
              type: 'agent',
              properties: {
                agentRef: { agentId: RESEARCHER_ID, version: 'current' },
              },
            },
          ],
          edges: [{ id: 'e1', source: 'n_trigger', target: 'n_agent' }],
        },
      },
      catalog,
    );

    expect(draft?.graphSpec.nodes).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ type: 'trigger' }),
        expect.objectContaining({
          type: 'agent',
          properties: {
            agentRef: { agentId: RESEARCHER_ID, version: 'current' },
          },
        }),
      ]),
    );
  });

  it('remaps unknown agent ids onto the catalog', () => {
    const draft = normalizeWorkflowDraft(
      {
        name: 'Research brief',
        graphSpec: {
          nodes: [
            { id: 'n_agent', type: 'agent', properties: { agentRef: { agentId: 'missing' } } },
          ],
          edges: [],
        },
      },
      catalog,
    );

    expect(draft?.graphSpec.nodes.find((node) => node.type === 'agent')).toMatchObject({
      properties: { agentRef: { agentId: RESEARCHER_ID, version: 'current' } },
    });
  });

  it('drops agent nodes when the catalog is empty', () => {
    const draft = normalizeWorkflowDraft(
      {
        name: 'Empty',
        graphSpec: {
          nodes: [
            { id: 'n_agent', type: 'agent', properties: { agentRef: { agentId: 'missing' } } },
          ],
          edges: [],
        },
      },
      { agents: [], teams: [], tools: [] },
    );

    expect(draft?.graphSpec.nodes.some((node) => node.type === 'agent')).toBe(false);
    expect(draft?.graphSpec.nodes.some((node) => node.type === 'trigger')).toBe(true);
  });
});

describe('WorkflowGenerateService', () => {
  let service: WorkflowGenerateService;
  let modelChatClient: { complete: jest.Mock };
  let graphValidator: { validate: jest.Mock };

  beforeEach(async () => {
    modelChatClient = { complete: jest.fn() };
    graphValidator = { validate: jest.fn().mockResolvedValue({ valid: true, errors: [] }) };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        WorkflowGenerateService,
        {
          provide: AgentsService,
          useValue: { list: jest.fn().mockResolvedValue({ items: catalog.agents }) },
        },
        { provide: TeamsService, useValue: { list: jest.fn().mockResolvedValue({ items: [] }) } },
        { provide: ToolsService, useValue: { list: jest.fn().mockResolvedValue({ items: catalog.tools }) } },
        {
          provide: ProvidersService,
          useValue: {
            listProviders: jest.fn().mockResolvedValue({
              providers: [
                {
                  id: 'openai',
                  configured: true,
                  models: [{ id: 'gpt-4.1' }],
                },
              ],
            }),
            firstConfiguredProvider: jest.fn().mockReturnValue({
              id: 'openai',
              models: [{ id: 'gpt-4.1' }],
            }),
          },
        },
        { provide: ModelChatClient, useValue: modelChatClient },
        { provide: GraphValidatorService, useValue: graphValidator },
        {
          provide: WorkspacesService,
          useValue: { resolveDefaultWorkspaceId: jest.fn().mockResolvedValue('ws_1') },
        },
      ],
    }).compile();

    service = module.get(WorkflowGenerateService);
  });

  it('returns a validated draft', async () => {
    modelChatClient.complete.mockResolvedValue(
      JSON.stringify({
        message: 'I can create this now.',
        canCreate: true,
        draft: {
          name: 'Research brief',
          description: 'Research then write',
          graphSpec: {
            schemaVersion: '1.0',
            meta: { name: 'Research brief' },
            nodes: [
              {
                id: 'n_trigger',
                type: 'trigger',
                properties: { triggerType: 'manual', inputSchema: { type: 'object' } },
              },
              {
                id: 'n_agent',
                type: 'agent',
                properties: { agentRef: { agentId: RESEARCHER_ID, version: 'current' } },
              },
            ],
            edges: [{ id: 'e1', source: 'n_trigger', target: 'n_agent' }],
          },
        },
      }),
    );

    const result = await service.generate({
      messages: [{ role: 'user', content: 'Research then write a brief' }],
    });

    expect(result.canCreate).toBe(true);
    expect(result.draft?.name).toBe('Research brief');
    expect(graphValidator.validate).toHaveBeenCalled();
  });

  it('keeps canCreate false when validation fails', async () => {
    graphValidator.validate.mockResolvedValue({
      valid: false,
      errors: [{ message: 'Referenced agent does not exist.' }],
    });
    modelChatClient.complete.mockResolvedValue(
      JSON.stringify({
        message: 'Drafted.',
        canCreate: true,
        draft: {
          name: 'Broken',
          graphSpec: { nodes: [], edges: [] },
        },
      }),
    );

    const result = await service.generate({
      messages: [{ role: 'user', content: 'Do a thing' }],
    });

    expect(result.canCreate).toBe(false);
    expect(result.message).toContain('Referenced agent does not exist.');
  });
});
