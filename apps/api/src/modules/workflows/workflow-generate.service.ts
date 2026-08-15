import {
  GRAPH_SPEC_SCHEMA_VERSION,
  NodeType,
  type GraphEdge,
  type GraphNode,
  type GraphSpec,
  type JsonObject,
} from '@aios/shared';
import { Injectable } from '@nestjs/common';
import { AgentsService } from '../agents/agents.service';
import { ModelChatClient } from '../providers/model-chat.client';
import { ProvidersService } from '../providers/providers.service';
import { TeamsService } from '../teams/teams.service';
import { ToolsService } from '../tools/tools.service';
import { validationProblem } from '../workspaces/exceptions/problem.exception';
import { WorkspacesService } from '../workspaces/workspaces.service';
import type { GenerateWorkflowDto } from './dto/workflow.dto';
import { GraphValidatorService } from './graph-validator.service';

export interface WorkflowGenerateDraft {
  name: string;
  description?: string;
  graphSpec: GraphSpec;
}

export interface WorkflowGenerateResponse {
  message: string;
  draft: WorkflowGenerateDraft | null;
  canCreate: boolean;
}

interface Catalog {
  agents: Array<{ id: string; name: string; description?: string | null }>;
  teams: Array<{ id: string; name: string; description?: string | null }>;
  tools: Array<{ id: string; name: string; description?: string | null }>;
}

interface RawDraft {
  name?: string;
  description?: string;
  graphSpec?: unknown;
}

const GENERATE_SYSTEM_PROMPT = `You help a user design a multi-agent workflow graph.
Ask follow-up questions until you have enough to fill a complete draft.
When the draft is ready, set canCreate to true and include the draft.
Always reply with a single JSON object (no markdown) of this shape:
{
  "message": "plain language reply to the user",
  "canCreate": boolean,
  "draft": null or {
    "name": "short name",
    "description": "one sentence",
    "graphSpec": { "schemaVersion": "1.0", "meta": { "name": "...", "description": "..." }, "nodes": [...], "edges": [...] }
  }
}
Rules:
- Include exactly one trigger node (type "trigger", triggerType "manual").
- Agent nodes must use agentRef.agentId from the catalog and version "current".
- Team nodes must use teamRef.teamId from the catalog. Omit teams if the catalog has none.
- Tool nodes must use toolId from the catalog.
- Allowed node types: trigger, agent, team, decision, loop, parallel, human_approval, tool.
- Every non-trigger node must be reachable from the trigger via edges.
- Node ids must be unique. Edge source/target must match node ids.
- Give every node a label and position {x,y}.
- Prefer simple linear graphs unless the user asks for branching, loops, or approval.
- Do not claim the workflow already exists. The user must confirm create or save in the UI.
- If a current graph is provided, edit that graph instead of starting from scratch.`;

@Injectable()
export class WorkflowGenerateService {
  constructor(
    private readonly agentsService: AgentsService,
    private readonly teamsService: TeamsService,
    private readonly toolsService: ToolsService,
    private readonly providersService: ProvidersService,
    private readonly modelChatClient: ModelChatClient,
    private readonly graphValidator: GraphValidatorService,
    private readonly workspacesService: WorkspacesService,
  ) {}

  async generate(dto: GenerateWorkflowDto): Promise<WorkflowGenerateResponse> {
    const catalogProviders = await this.providersService.listProviders();
    const provider =
      this.providersService.firstConfiguredProvider(catalogProviders);
    if (!provider || provider.models.length === 0) {
      throw validationProblem(
        'No model provider is configured. Add an API key or Ollama URL in Settings.',
      );
    }

    const [agents, teams, tools] = await Promise.all([
      this.agentsService.list({ limit: 100 }),
      this.teamsService.list({ limit: 100 }),
      this.toolsService.list(),
    ]);
    const catalog: Catalog = {
      agents: agents.items,
      teams: teams.items,
      tools: tools.items,
    };

    const currentGraph = dto.currentGraphSpec
      ? `\n\nCurrent graph (edit this):\n${JSON.stringify(dto.currentGraphSpec)}`
      : '';

    const content = await this.modelChatClient.complete({
      provider: provider.id,
      model: provider.models[0].id,
      messages: [
        {
          role: 'system',
          content: `${GENERATE_SYSTEM_PROMPT}\n\nAgents:\n${catalogLines(catalog.agents)}\n\nTeams:\n${catalogLines(catalog.teams)}\n\nTools:\n${catalogLines(catalog.tools)}${currentGraph}`,
        },
        ...dto.messages.map((message) => ({
          role: message.role,
          content: message.content,
        })),
      ],
    });

    const parsed = parseWorkflowGeneratePayload(content);
    const draft = parsed.draft
      ? normalizeWorkflowDraft(parsed.draft, catalog)
      : null;
    if (!draft) {
      return {
        message: parsed.message,
        draft: null,
        canCreate: false,
      };
    }

    const workspaceId =
      await this.workspacesService.resolveDefaultWorkspaceId();
    const validation = await this.graphValidator.validate(
      draft.graphSpec,
      workspaceId,
    );
    if (!validation.valid) {
      const errors = validation.errors
        .map((error) => error.message)
        .join('; ');
      return {
        message: `${parsed.message}\n\nThe draft is not valid yet: ${errors}`,
        draft,
        canCreate: false,
      };
    }

    return {
      message: parsed.message,
      draft,
      canCreate: Boolean(parsed.canCreate),
    };
  }
}

function catalogLines(
  items: Array<{ id: string; name: string; description?: string | null }>,
): string {
  if (items.length === 0) {
    return '(none)';
  }
  return items
    .map(
      (item) =>
        `- ${item.id} | ${item.name}${item.description ? ` — ${item.description}` : ''}`,
    )
    .join('\n');
}

export function parseWorkflowGeneratePayload(content: string): {
  message: string;
  canCreate: boolean;
  draft: RawDraft | null;
} {
  const jsonText = extractJsonObject(content);
  let parsed: unknown;
  try {
    parsed = JSON.parse(jsonText);
  } catch {
    throw validationProblem(
      'Model did not return valid JSON for workflow generate',
    );
  }
  if (!isRecord(parsed) || typeof parsed.message !== 'string') {
    throw validationProblem('Model generate payload is missing a message');
  }
  return {
    message: parsed.message,
    canCreate: parsed.canCreate === true,
    draft: isRecord(parsed.draft) ? parsed.draft : null,
  };
}

export function normalizeWorkflowDraft(
  raw: RawDraft,
  catalog: Catalog,
): WorkflowGenerateDraft | null {
  const name = raw.name?.trim();
  if (!name || !isRecord(raw.graphSpec)) {
    return null;
  }

  const rawNodes = Array.isArray(raw.graphSpec.nodes)
    ? raw.graphSpec.nodes
    : [];
  const nodes: GraphNode[] = [];
  for (const item of rawNodes) {
    const node = normalizeNode(item, catalog, nodes.length);
    if (node) {
      nodes.push(node);
    }
  }

  const seen = new Set<string>();
  const uniqueNodes: GraphNode[] = [];
  for (const node of nodes) {
    if (seen.has(node.id)) {
      continue;
    }
    seen.add(node.id);
    uniqueNodes.push(node);
  }

  const triggerNodes = uniqueNodes.filter(
    (node) => node.type === NodeType.TRIGGER,
  );
  const rest = uniqueNodes.filter((node) => node.type !== NodeType.TRIGGER);
  const trigger = triggerNodes[0] ?? emptyTrigger();
  const laidOut = [trigger, ...rest].map((node, index) => ({
    ...node,
    position:
      Number.isFinite(node.position?.x) && Number.isFinite(node.position?.y)
        ? node.position
        : { x: 80 + index * 220, y: 200 },
  }));
  const nodeIds = new Set(laidOut.map((node) => node.id));

  const rawEdges = Array.isArray(raw.graphSpec.edges)
    ? raw.graphSpec.edges
    : [];
  const edges: GraphEdge[] = [];
  const edgeIds = new Set<string>();
  for (const item of rawEdges) {
    if (!isRecord(item)) {
      continue;
    }
    const source = typeof item.source === 'string' ? item.source : '';
    const target = typeof item.target === 'string' ? item.target : '';
    if (!nodeIds.has(source) || !nodeIds.has(target) || source === target) {
      continue;
    }
    const id =
      typeof item.id === 'string' && item.id && !edgeIds.has(item.id)
        ? item.id
        : `e_${source}_${target}_${edges.length}`;
    edgeIds.add(id);
    edges.push({
      id,
      source,
      target,
      ...(typeof item.sourceHandle === 'string'
        ? { sourceHandle: item.sourceHandle }
        : {}),
    });
  }

  if (
    rest[0] &&
    !edges.some((edge) => edge.source === trigger.id && edge.target === rest[0]!.id)
  ) {
    edges.unshift({
      id: `e_${trigger.id}_${rest[0].id}`,
      source: trigger.id,
      target: rest[0].id,
    });
  }

  const description =
    (typeof raw.description === 'string' && raw.description.trim()) ||
    (typeof raw.graphSpec.meta === 'object' &&
    raw.graphSpec.meta &&
    !Array.isArray(raw.graphSpec.meta) &&
    typeof (raw.graphSpec.meta as { description?: unknown }).description ===
      'string'
      ? (raw.graphSpec.meta as { description: string }).description.trim()
      : '');

  return {
    name,
    description: description || undefined,
    graphSpec: {
      schemaVersion: GRAPH_SPEC_SCHEMA_VERSION,
      meta: {
        name,
        ...(description ? { description } : {}),
      },
      nodes: laidOut,
      edges,
    },
  };
}

function emptyTrigger(): GraphNode {
  return {
    id: 'n_trigger',
    type: NodeType.TRIGGER,
    label: 'Trigger',
    position: { x: 80, y: 200 },
    properties: {
      triggerType: 'manual',
      inputSchema: {
        type: 'object',
        properties: {
          task: { type: 'string', title: 'Task' },
        },
      },
    },
  };
}

function normalizeNode(
  raw: unknown,
  catalog: Catalog,
  index: number,
): GraphNode | null {
  if (!isRecord(raw) || typeof raw.type !== 'string') {
    return null;
  }
  const id =
    typeof raw.id === 'string' && raw.id.trim()
      ? raw.id.trim()
      : `n_${raw.type}_${index}`;
  const label = typeof raw.label === 'string' ? raw.label : undefined;
  const position =
    isRecord(raw.position) &&
    typeof raw.position.x === 'number' &&
    typeof raw.position.y === 'number'
      ? { x: raw.position.x, y: raw.position.y }
      : { x: 80 + index * 220, y: 200 };
  const properties = isRecord(raw.properties) ? raw.properties : {};

  switch (raw.type) {
    case NodeType.TRIGGER:
      return {
        id,
        type: NodeType.TRIGGER,
        label: label ?? 'Trigger',
        position,
        properties: {
          triggerType: 'manual',
          inputSchema: isRecord(properties.inputSchema)
            ? properties.inputSchema
            : {
                type: 'object',
                properties: { task: { type: 'string', title: 'Task' } },
              },
        },
      };
    case NodeType.AGENT: {
      const fallback = catalog.agents[0];
      if (!fallback) {
        return null;
      }
      const requested =
        isRecord(properties.agentRef) &&
        typeof properties.agentRef.agentId === 'string'
          ? properties.agentRef.agentId
          : '';
      const agentId = catalog.agents.some((agent) => agent.id === requested)
        ? requested
        : fallback.id;
      return {
        id,
        type: NodeType.AGENT,
        label: label ?? 'Agent',
        position,
        properties: {
          agentRef: { agentId, version: 'current' },
          ...(typeof properties.promptOverride === 'string'
            ? { promptOverride: properties.promptOverride }
            : {}),
          ...(isRecord(properties.inputMapping)
            ? { inputMapping: properties.inputMapping as Record<string, string> }
            : {}),
          ...(typeof properties.outputKey === 'string'
            ? { outputKey: properties.outputKey }
            : {}),
        },
      };
    }
    case NodeType.TEAM: {
      const fallback = catalog.teams[0];
      if (!fallback) {
        return null;
      }
      const requested =
        isRecord(properties.teamRef) &&
        typeof properties.teamRef.teamId === 'string'
          ? properties.teamRef.teamId
          : '';
      const teamId = catalog.teams.some((team) => team.id === requested)
        ? requested
        : fallback.id;
      return {
        id,
        type: NodeType.TEAM,
        label: label ?? 'Team',
        position,
        properties: {
          teamRef: { teamId },
          mode: properties.mode === 'dynamic' ? 'dynamic' : 'sequential',
        },
      };
    }
    case NodeType.TOOL: {
      const fallback = catalog.tools[0];
      if (!fallback) {
        return null;
      }
      const requested =
        typeof properties.toolId === 'string' ? properties.toolId : '';
      const toolId = catalog.tools.some((tool) => tool.id === requested)
        ? requested
        : fallback.id;
      return {
        id,
        type: NodeType.TOOL,
        label: label ?? 'Tool',
        position,
        properties: {
          toolId,
          config: isRecord(properties.config)
            ? (properties.config as JsonObject)
            : {},
        },
      };
    }
    case NodeType.DECISION:
      return {
        id,
        type: NodeType.DECISION,
        label: label ?? 'Decision',
        position,
        properties: {
          conditions: [
            {
              id: 'pass',
              label: 'Pass',
              when: { field: 'nodes.prev.passed', op: 'eq', value: true },
            },
          ],
          defaultHandle:
            typeof properties.defaultHandle === 'string'
              ? properties.defaultHandle
              : 'default',
        },
      };
    case NodeType.LOOP:
      return {
        id,
        type: NodeType.LOOP,
        label: label ?? 'Loop',
        position,
        properties: {
          mode: properties.mode === 'while' ? 'while' : 'count',
          maxIterations:
            typeof properties.maxIterations === 'number'
              ? properties.maxIterations
              : 10,
          ...(typeof properties.count === 'number'
            ? { count: properties.count }
            : { count: 3 }),
        },
      };
    case NodeType.PARALLEL:
      return {
        id,
        type: NodeType.PARALLEL,
        label: label ?? 'Parallel',
        position,
        properties: {
          branches: [
            { id: 'branch_a', label: 'Branch A' },
            { id: 'branch_b', label: 'Branch B' },
          ],
          joinNodeId:
            typeof properties.joinNodeId === 'string'
              ? properties.joinNodeId
              : '',
          failurePolicy: 'fail_fast',
          joinPolicy: 'all',
        },
      };
    case NodeType.HUMAN_APPROVAL:
      return {
        id,
        type: NodeType.HUMAN_APPROVAL,
        label: label ?? 'Human Approval',
        position,
        properties: {
          title:
            typeof properties.title === 'string'
              ? properties.title
              : 'Review required',
          instructions:
            typeof properties.instructions === 'string'
              ? properties.instructions
              : 'Please review and approve or reject.',
        },
      };
    default:
      return null;
  }
}

function extractJsonObject(content: string): string {
  const trimmed = content.trim();
  const fenced = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fenced?.[1]) {
    return fenced[1].trim();
  }
  const start = trimmed.indexOf('{');
  const end = trimmed.lastIndexOf('}');
  if (start >= 0 && end > start) {
    return trimmed.slice(start, end + 1);
  }
  return trimmed;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}
