import {
  GraphSpec,
  Guardrails,
  NodeType,
  ResolvedSpec,
  RunStatus,
  TriggerType,
} from '@aios/shared';
import { newUuidV7 } from './runs.utils';
import type {
  AgentVersionSnapshot,
  GraphNode,
  TeamSnapshot,
  ToolSnapshot,
} from '@aios/shared';

export interface WorkflowVersionForRun {
  id: string;
  workflowId: string;
  workspaceId: string;
  versionNumber: number;
  graphSpec: GraphSpec;
}

export interface ResolvedRunContext {
  workflowId: string;
  workflowVersionId: string;
  workspaceId: string;
  resolvedSpec: ResolvedSpec;
  guardrailsSnapshot: Guardrails;
}

export interface AgentResolver {
  resolveAgentPin(
    agentId: string,
    version: number | 'current',
  ): Promise<AgentVersionSnapshot>;
  resolveAgentVersionPin(
    agentId: string,
    agentVersionId: string,
  ): Promise<AgentVersionSnapshot>;
}

export interface TeamResolver {
  buildTeamSnapshot(teamId: string): Promise<TeamSnapshot>;
}

export interface ToolResolver {
  buildToolSnapshot(
    toolId: string,
    config: ToolSnapshot['config'],
  ): Promise<ToolSnapshot>;
}

export async function buildResolvedSpec(
  graphSpec: GraphSpec,
  agents: AgentResolver,
  teams: TeamResolver,
  tools: ToolResolver,
): Promise<
  Pick<ResolvedSpec, 'agentPins' | 'teamSnapshots' | 'toolSnapshots'>
> {
  const agentPins: ResolvedSpec['agentPins'] = {};
  const teamSnapshots: ResolvedSpec['teamSnapshots'] = {};
  const toolSnapshots: ResolvedSpec['toolSnapshots'] = {};
  const assignPin = (pin: AgentVersionSnapshot) => {
    const existing = agentPins[pin.agentId];
    if (existing && existing.agentVersionId !== pin.agentVersionId) {
      throw new Error(
        `Agent ${pin.agentId} resolves to conflicting versions ${existing.agentVersionId} and ${pin.agentVersionId}`,
      );
    }
    agentPins[pin.agentId] = pin;
  };

  for (const node of graphSpec.nodes) {
    if (node.type === NodeType.AGENT) {
      const agentNode = node;
      const pin = await agents.resolveAgentPin(
        agentNode.properties.agentRef.agentId,
        agentNode.properties.agentRef.version,
      );
      assignPin(pin);
    }
    if (node.type === NodeType.TEAM) {
      const teamNode = node;
      const snapshot = await teams.buildTeamSnapshot(
        teamNode.properties.teamRef.teamId,
      );
      teamSnapshots[teamNode.properties.teamRef.teamId] = snapshot;
      for (const member of snapshot.members) {
        assignPin(
          await agents.resolveAgentVersionPin(
            member.agentId,
            member.agentVersionId,
          ),
        );
      }

      const supervisorAgentId = snapshot.supervisorConfig.agentId;
      const supervisorVersionId = snapshot.supervisorConfig.agentVersionId;
      if (
        typeof supervisorAgentId === 'string' &&
        typeof supervisorVersionId === 'string'
      ) {
        assignPin(
          await agents.resolveAgentVersionPin(
            supervisorAgentId,
            supervisorVersionId,
          ),
        );
      }
    }
    if (node.type === NodeType.TOOL) {
      const toolNode = node;
      toolSnapshots[toolNode.properties.toolId] = await tools.buildToolSnapshot(
        toolNode.properties.toolId,
        toolNode.properties.config ?? {},
      );
    }
  }

  return { agentPins, teamSnapshots, toolSnapshots };
}

export function mergeGuardrails(
  workflowSpec: GraphSpec,
  workspaceDefaults: Guardrails = {},
): Guardrails {
  return {
    ...workspaceDefaults,
    ...(workflowSpec.meta.guardrails ?? {}),
  };
}

export function findTriggerNode(graphSpec: GraphSpec): GraphNode | undefined {
  return graphSpec.nodes.find((node) => node.type === NodeType.TRIGGER);
}

export function defaultTraceId(): string {
  return newUuidV7().replace(/-/g, '').slice(0, 32);
}

export { RunStatus, TriggerType };
