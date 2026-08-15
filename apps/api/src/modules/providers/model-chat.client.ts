import {
  modelSupportsMaxTokens,
  modelSupportsTemperature,
} from '@aios/shared';
import { Injectable } from '@nestjs/common';
import {
  internalProblem,
  validationProblem,
} from '../workspaces/exceptions/problem.exception';
import { ProviderId } from './constants/providers.constants';
import { ProvidersService } from './providers.service';

export interface ChatCompletionMessage {
  role: 'system' | 'user' | 'assistant';
  content: string;
}

const CHAT_TIMEOUT_MS = 60_000;
const DEFAULT_MAX_OUTPUT_TOKENS = 2048;

@Injectable()
export class ModelChatClient {
  constructor(private readonly providersService: ProvidersService) {}

  async complete(input: {
    provider: string;
    model: string;
    messages: ChatCompletionMessage[];
  }): Promise<string> {
    if (input.provider === ProviderId.OPENAI) {
      return this.completeOpenAi(input.model, input.messages);
    }
    if (input.provider === ProviderId.ANTHROPIC) {
      return this.completeAnthropic(input.model, input.messages);
    }
    if (input.provider === ProviderId.OLLAMA) {
      return this.completeOllama(input.model, input.messages);
    }
    throw validationProblem(`Unsupported provider: ${input.provider}`);
  }

  private async completeOpenAi(
    model: string,
    messages: ChatCompletionMessage[],
  ): Promise<string> {
    const apiKey = this.providersService.getOpenAiApiKey();
    if (!apiKey) {
      throw validationProblem('OPENAI_API_KEY is not configured');
    }
    const body: Record<string, unknown> = { model, messages };
    if (modelSupportsTemperature(model)) {
      body.temperature = 0.2;
    }
    if (modelSupportsMaxTokens(model)) {
      body.max_tokens = DEFAULT_MAX_OUTPUT_TOKENS;
    } else {
      body.max_completion_tokens = DEFAULT_MAX_OUTPUT_TOKENS;
    }
    const response = await fetch('https://api.openai.com/v1/chat/completions', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(CHAT_TIMEOUT_MS),
    });
    const payload = await readJson(response);
    if (!response.ok) {
      throw internalProblem(
        jsonErrorMessage(payload) ?? `OpenAI request failed (${response.status})`,
      );
    }
    const content = asRecord(payload).choices;
    const text =
      Array.isArray(content) && asRecord(content[0])?.message
        ? String(asRecord(asRecord(content[0]).message)?.content ?? '').trim()
        : '';
    if (!text) {
      throw internalProblem('OpenAI returned an empty response');
    }
    return text;
  }

  private async completeAnthropic(
    model: string,
    messages: ChatCompletionMessage[],
  ): Promise<string> {
    const apiKey = this.providersService.getAnthropicApiKey();
    if (!apiKey) {
      throw validationProblem('ANTHROPIC_API_KEY is not configured');
    }
    const system = messages
      .filter((message) => message.role === 'system')
      .map((message) => message.content)
      .join('\n\n');
    const body: Record<string, unknown> = {
      model,
      max_tokens: DEFAULT_MAX_OUTPUT_TOKENS,
      system,
      messages: messages
        .filter((message) => message.role !== 'system')
        .map((message) => ({
          role: message.role,
          content: message.content,
        })),
    };
    if (modelSupportsTemperature(model)) {
      body.temperature = 0.2;
    }
    const response = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: {
        'x-api-key': apiKey,
        'anthropic-version': '2023-06-01',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(CHAT_TIMEOUT_MS),
    });
    const payload = await readJson(response);
    if (!response.ok) {
      throw internalProblem(
        jsonErrorMessage(payload) ??
          `Anthropic request failed (${response.status})`,
      );
    }
    const blocks = asRecord(payload).content;
    const text = Array.isArray(blocks)
      ? blocks
          .map((block) => asRecord(block))
          .filter((block) => block.type === 'text' && block.text)
          .map((block) => String(block.text))
          .join('')
          .trim()
      : '';
    if (!text) {
      throw internalProblem('Anthropic returned an empty response');
    }
    return text;
  }

  private async completeOllama(
    model: string,
    messages: ChatCompletionMessage[],
  ): Promise<string> {
    const baseUrl = this.providersService.resolveOllamaBaseUrl();
    const options: Record<string, unknown> = {};
    if (modelSupportsTemperature(model)) {
      options.temperature = 0.2;
    }
    if (modelSupportsMaxTokens(model)) {
      options.num_predict = DEFAULT_MAX_OUTPUT_TOKENS;
    }
    const response = await fetch(`${baseUrl}/api/chat`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model,
        messages,
        stream: false,
        options,
      }),
      signal: AbortSignal.timeout(CHAT_TIMEOUT_MS),
    });
    const payload = await readJson(response);
    if (!response.ok) {
      throw internalProblem(
        jsonErrorMessage(payload) ?? `Ollama request failed (${response.status})`,
      );
    }
    const text = String(
      asRecord(asRecord(payload).message)?.content ?? '',
    ).trim();
    if (!text) {
      throw internalProblem('Ollama returned an empty response');
    }
    return text;
  }
}

async function readJson(response: Response): Promise<unknown> {
  const raw = await response.text();
  if (!raw) {
    return {};
  }
  try {
    return JSON.parse(raw) as unknown;
  } catch {
    return { error: { message: raw.slice(0, 200) } };
  }
}

function asRecord(value: unknown): Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

function jsonErrorMessage(payload: unknown): string | undefined {
  const record = asRecord(payload);
  const nested = asRecord(record.error);
  if (typeof nested.message === 'string' && nested.message) {
    return nested.message;
  }
  if (typeof record.error === 'string' && record.error) {
    return record.error;
  }
  return undefined;
}
