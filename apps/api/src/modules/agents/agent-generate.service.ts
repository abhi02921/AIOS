import { MemoryType, ModelProvider } from '@aios/shared';
import { Injectable } from '@nestjs/common';
import { validationProblem } from '../workspaces/exceptions/problem.exception';
import { ModelChatClient } from '../providers/model-chat.client';
import type {
  ProviderModelDto,
  ProviderSummaryDto,
} from '../providers/dto/provider.dto';
import { ProvidersService } from '../providers/providers.service';
import { ToolsService } from '../tools/tools.service';
import type { GenerateAgentDto } from './dto/agent.dto';

export interface AgentGenerateDraft {
  name: string;
  description?: string;
  instructions: string;
  modelProvider: (typeof ModelProvider)[keyof typeof ModelProvider];
  modelId: string;
  temperature?: number | null;
  memoryType: (typeof MemoryType)[keyof typeof MemoryType];
  tools: Array<{ toolId: string; config: Record<string, unknown> }>;
}

export interface AgentGenerateResponse {
  message: string;
  draft: AgentGenerateDraft | null;
  canCreate: boolean;
}

const GENERATE_SYSTEM_PROMPT = `You help a user design a reusable AI agent for a workflow builder.
Ask follow-up questions until you have enough to fill a complete draft.
When the draft is ready, set canCreate to true and include the draft.
Always reply with a single JSON object (no markdown) of this shape:
{
  "message": "plain language reply to the user",
  "canCreate": boolean,
  "draft": null or {
    "name": "short name",
    "description": "one sentence",
    "instructions": "full system instructions the model should follow",
    "modelProvider": "openai" | "anthropic" | "ollama",
    "modelId": "id from the provided catalog",
    "temperature": number 0-2 or null,
    "tools": [{ "toolId": "uuid from catalog", "config": {} }]
  }
}
Rules:
- Only use modelProvider/modelId from the catalog.
- Only use toolIds from the catalog. Omit tools if none are needed.
- If the chosen model does not support temperature, set temperature to null.
- Do not claim the agent already exists. The user must confirm create in the UI.`;

@Injectable()
export class AgentGenerateService {
  constructor(
    private readonly providersService: ProvidersService,
    private readonly toolsService: ToolsService,
    private readonly modelChatClient: ModelChatClient,
  ) {}

  async generate(dto: GenerateAgentDto): Promise<AgentGenerateResponse> {
    const catalog = await this.providersService.listProviders();
    const target = this.providersService.resolveChatModel(
      catalog,
      dto.modelProvider ?? dto.draft?.modelProvider,
      dto.modelId ?? dto.draft?.modelId,
    );
    if (!target) {
      throw validationProblem(
        'No model provider is configured. Add an API key or Ollama URL in Settings.',
      );
    }

    const tools = await this.toolsService.list();
    const toolLines = tools.items
      .map(
        (tool) =>
          `- ${tool.id} | ${tool.key} | ${tool.name}${tool.description ? ` — ${tool.description}` : ''}`,
      )
      .join('\n');
    const modelLines = catalog.providers
      .map((item) => {
        const models = item.models
          .map(
            (model) =>
              `${model.id} (temperature:${model.supportsTemperature ? 'yes' : 'no'})`,
          )
          .join(', ');
        return `- ${item.id}${item.configured ? '' : ' (not configured)'}: ${models}`;
      })
      .join('\n');
    const draftContext = dto.draft
      ? `\n\nCurrent draft (user may have edited this; update it, do not ignore it):\n${JSON.stringify(dto.draft)}`
      : '';

    const content = await this.modelChatClient.complete({
      provider: target.provider.id,
      model: target.model.id,
      messages: [
        {
          role: 'system',
          content: `${GENERATE_SYSTEM_PROMPT}\n\nCatalog:\n${modelLines}\n\nTools:\n${toolLines || '(none)'}${draftContext}`,
        },
        ...dto.messages.map((message) => ({
          role: message.role,
          content: message.content,
        })),
      ],
    });

    const parsed = parseGeneratePayload(content);
    const draft = parsed.draft
      ? this.normalizeDraft(parsed.draft, catalog.providers, tools.items)
      : null;
    const canCreate = Boolean(parsed.canCreate && draft);
    return {
      message: parsed.message,
      draft,
      canCreate,
    };
  }

  private normalizeDraft(
    raw: RawDraft,
    providers: ProviderSummaryDto[],
    tools: Array<{ id: string }>,
  ): AgentGenerateDraft | null {
    const name = raw.name?.trim();
    const instructions = raw.instructions?.trim();
    if (!name || !instructions) {
      return null;
    }

    const provider =
      providers.find(
        (item) => item.id === raw.modelProvider && item.configured,
      ) ?? providers.find((item) => item.configured);
    if (!provider) {
      return null;
    }
    const model =
      provider.models.find((item) => item.id === raw.modelId) ??
      provider.models[0];
    if (!model) {
      return null;
    }

    const toolIds = new Set(tools.map((tool) => tool.id));
    const selectedTools = (raw.tools ?? []).filter((tool) =>
      toolIds.has(tool.toolId),
    );

    return {
      name,
      description: raw.description?.trim() || undefined,
      instructions,
      modelProvider: provider.id,
      modelId: model.id,
      temperature: temperatureForModel(model, raw.temperature),
      memoryType: MemoryType.SESSION,
      tools: selectedTools.map((tool) => ({
        toolId: tool.toolId,
        config: tool.config ?? {},
      })),
    };
  }
}

interface RawDraft {
  name?: string;
  description?: string;
  instructions?: string;
  modelProvider?: string;
  modelId?: string;
  temperature?: number | null;
  tools?: Array<{ toolId: string; config?: Record<string, unknown> }>;
}

function temperatureForModel(
  model: ProviderModelDto,
  value: number | null | undefined,
): number | null | undefined {
  if (!model.supportsTemperature) {
    return null;
  }
  if (value == null) {
    return undefined;
  }
  if (!Number.isFinite(value) || value < 0 || value > 2) {
    return undefined;
  }
  return value;
}

export function parseGeneratePayload(content: string): {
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
      'Model did not return valid JSON for agent generate',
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
