import type {
  GraphSpec,
  Guardrails,
  MemoryType,
  ModelProvider,
} from '@aios/shared';
import type { JsonObject } from '@aios/shared';
import type { SupervisorConfigPayload } from '../../teams/dto/team.dto';

export interface TemplateBundleAgentTool {
  toolId: string;
  config?: JsonObject;
}

export interface TemplateBundleAgent {
  key: string;
  name: string;
  description?: string;
  role?: string;
  goal?: string;
  instructions?: string;
  systemPrompt?: string;
  modelProvider: ModelProvider;
  modelId: string;
  temperature?: number | null;
  maxTokens?: number;
  memoryType: MemoryType;
  retryMax?: number;
  retryBackoffMs?: number;
  timeoutSeconds?: number;
  guardrails?: Guardrails;
  tools?: TemplateBundleAgentTool[];
}

export interface TemplateBundleTeamMember {
  agentKey: string;
  role: string;
  order: number;
}

export interface TemplateBundleTeam {
  key: string;
  name: string;
  description?: string;
  supervisorConfig?: SupervisorConfigPayload;
  members: TemplateBundleTeamMember[];
}

export interface TemplateBundle {
  agents: TemplateBundleAgent[];
  teams?: TemplateBundleTeam[];
  tools?: string[];
  workflow: GraphSpec;
}
