import type {
  AgentSummary,
  Guardrails,
  ISODateTime,
  JsonObject,
  MemoryType,
  ModelProvider,
  UUID,
} from '@aios/shared';
import { Agent } from '../entities/agent.entity';
import { AgentVersion } from '../entities/agent-version.entity';
import { AgentVersionTool } from '../entities/agent-version-tool.entity';
import { parseStoredTemperature } from '../utils/agent-instructions.util';

export interface AgentVersionResponse {
  id: UUID;
  agentId: UUID;
  versionNumber: number;
  role: string | null;
  goal: string | null;
  instructions: string;
  systemPrompt: string;
  modelProvider: ModelProvider;
  modelId: string;
  temperature: number | null;
  maxTokens: number | null;
  memoryType: MemoryType;
  retryMax: number;
  retryBackoffMs: number;
  timeoutSeconds: number | null;
  guardrails: Guardrails;
  tools: Array<{ id: UUID; toolId: UUID; config: JsonObject }>;
  createdAt: ISODateTime;
  createdBy: string | null;
}

export interface AgentDetailResponse extends AgentSummary {
  currentVersion: AgentVersionResponse | null;
}

export function toAgentSummary(agent: Agent): AgentSummary {
  if (agent.currentVersionId == null) {
    throw new Error(
      `Agent ${agent.id} has no current version despite versionCount=${agent.versionCount}`,
    );
  }

  return {
    id: agent.id,
    name: agent.name,
    description: agent.description,
    currentVersionId: agent.currentVersionId,
    versionCount: agent.versionCount,
    createdAt: agent.createdAt.toISOString(),
    updatedAt: agent.updatedAt.toISOString(),
  };
}

export function toAgentVersionResponse(
  version: AgentVersion,
  tools: AgentVersionTool[] = version.tools ?? [],
): AgentVersionResponse {
  return {
    id: version.id,
    agentId: version.agentId,
    versionNumber: version.versionNumber,
    role: version.role,
    goal: version.goal,
    instructions: version.systemPrompt,
    systemPrompt: version.systemPrompt,
    modelProvider: version.modelProvider,
    modelId: version.modelId,
    temperature: parseStoredTemperature(version.temperature),
    maxTokens: version.maxTokens,
    memoryType: version.memoryType,
    retryMax: version.retryMax,
    retryBackoffMs: version.retryBackoffMs,
    timeoutSeconds: version.timeoutSeconds,
    guardrails: version.guardrails ?? {},
    tools: tools.map((tool) => ({
      id: tool.id,
      toolId: tool.toolId,
      config: tool.config ?? {},
    })),
    createdAt: version.createdAt.toISOString(),
    createdBy: version.createdBy,
  };
}

export function toAgentDetailResponse(
  agent: Agent,
  currentVersion: AgentVersion | null,
  tools: AgentVersionTool[] = [],
): AgentDetailResponse {
  const currentVersionId = agent.currentVersionId ?? currentVersion?.id;
  if (currentVersionId == null) {
    throw new Error(
      `Agent ${agent.id} has no resolvable current version pointer`,
    );
  }

  return {
    id: agent.id,
    name: agent.name,
    description: agent.description,
    currentVersionId,
    versionCount: agent.versionCount,
    createdAt: agent.createdAt.toISOString(),
    updatedAt: agent.updatedAt.toISOString(),
    currentVersion: currentVersion
      ? toAgentVersionResponse(currentVersion, tools)
      : null,
  };
}
