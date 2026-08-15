import {
  ModelProvider,
  NodeType,
  type AgentVersionSnapshot,
  type GraphSpec,
} from '@aios/shared';
import { buildResolvedSpec } from './resolved-spec.builder';

function pin(agentId: string, agentVersionId: string): AgentVersionSnapshot {
  return {
    agentId,
    agentVersionId,
    role: 'worker',
    goal: 'complete work',
    systemPrompt: 'Work safely.',
    modelProvider: ModelProvider.FAKE,
    modelId: 'fake-deterministic',
    temperature: 0,
    maxTokens: null,
    memoryType: 'none',
    retryMax: 1,
    retryBackoffMs: 10,
    timeoutSeconds: 30,
    guardrails: {},
    tools: [],
  };
}

const graphSpec = {
  schemaVersion: '1.0',
  meta: { name: 'snapshot test' },
  nodes: [
    {
      id: 'direct',
      type: NodeType.AGENT,
      position: { x: 0, y: 0 },
      properties: {
        agentRef: { agentId: 'agent-direct', version: 'current' },
      },
    },
    {
      id: 'team',
      type: NodeType.TEAM,
      position: { x: 100, y: 0 },
      properties: {
        teamRef: { teamId: 'team-1' },
        mode: 'sequential',
      },
    },
    {
      id: 'tool',
      type: NodeType.TOOL,
      position: { x: 200, y: 0 },
      properties: {
        toolId: 'tool-1',
        config: { operation: 'stringify', input: 'value' },
      },
    },
  ],
  edges: [],
} as GraphSpec;

describe('buildResolvedSpec', () => {
  it('pins direct agents, every team member, and tool definitions', async () => {
    const agents = {
      resolveAgentPin: jest
        .fn()
        .mockResolvedValue(pin('agent-direct', 'version-direct')),
      resolveAgentVersionPin: jest
        .fn()
        .mockResolvedValue(pin('agent-team', 'version-team')),
    };
    const teams = {
      buildTeamSnapshot: jest.fn().mockResolvedValue({
        teamId: 'team-1',
        name: 'Delivery',
        supervisorConfig: {},
        members: [
          {
            agentId: 'agent-team',
            agentVersionId: 'version-team',
            roleInTeam: 'developer',
            position: 0,
          },
        ],
      }),
    };
    const tools = {
      buildToolSnapshot: jest.fn().mockResolvedValue({
        toolId: 'tool-1',
        key: 'json_transform',
        kind: 'builtin',
        config: { operation: 'stringify', input: 'value' },
      }),
    };

    const result = await buildResolvedSpec(graphSpec, agents, teams, tools);

    expect(Object.keys(result.agentPins)).toEqual([
      'agent-direct',
      'agent-team',
    ]);
    expect(result.toolSnapshots['tool-1']?.key).toBe('json_transform');
    expect(agents.resolveAgentVersionPin).toHaveBeenCalledWith(
      'agent-team',
      'version-team',
    );
  });

  it('rejects conflicting pins for the same agent', async () => {
    const conflictGraph = {
      ...graphSpec,
      nodes: [
        graphSpec.nodes[0],
        {
          ...graphSpec.nodes[0],
          id: 'direct-two',
          properties: {
            agentRef: { agentId: 'agent-direct', version: 2 },
          },
        },
      ],
    } as GraphSpec;
    const agents = {
      resolveAgentPin: jest
        .fn()
        .mockResolvedValueOnce(pin('agent-direct', 'version-one'))
        .mockResolvedValueOnce(pin('agent-direct', 'version-two')),
      resolveAgentVersionPin: jest.fn(),
    };

    await expect(
      buildResolvedSpec(
        conflictGraph,
        agents,
        { buildTeamSnapshot: jest.fn() },
        { buildToolSnapshot: jest.fn() },
      ),
    ).rejects.toThrow('conflicting versions');
  });
});
