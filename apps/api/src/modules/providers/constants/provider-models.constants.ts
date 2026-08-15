import {
  modelSupportsMaxTokens,
  modelSupportsTemperature,
} from '@aios/shared';
import { ProviderId } from './providers.constants';

export interface ProviderModelDefinition {
  id: string;
  name: string;
  supportsTemperature: boolean;
  supportsMaxTokens: boolean;
}

export function withModelCapabilities(
  id: string,
  name = id,
): ProviderModelDefinition {
  return {
    id,
    name,
    supportsTemperature: modelSupportsTemperature(id),
    supportsMaxTokens: modelSupportsMaxTokens(id),
  };
}

export const OPENAI_MODELS: ProviderModelDefinition[] = [
  withModelCapabilities('gpt-5', 'GPT-5'),
  withModelCapabilities('gpt-5-mini', 'GPT-5 Mini'),
  withModelCapabilities('gpt-5-nano', 'GPT-5 Nano'),
  withModelCapabilities('gpt-4.1', 'GPT-4.1'),
  withModelCapabilities('gpt-4.1-mini', 'GPT-4.1 Mini'),
];

export const ANTHROPIC_MODELS: ProviderModelDefinition[] = [
  withModelCapabilities('claude-opus-4-20250514', 'Claude Opus 4'),
  withModelCapabilities('claude-sonnet-4-20250514', 'Claude Sonnet 4'),
  withModelCapabilities('claude-sonnet-4-5-20250929', 'Claude Sonnet 4.5'),
  withModelCapabilities('claude-haiku-4-5-20251001', 'Claude Haiku 4.5'),
];

export const FAKE_MODELS: ProviderModelDefinition[] = [
  withModelCapabilities('fake-deterministic', 'Fake Deterministic Model'),
];

export const OLLAMA_FALLBACK_MODELS: ProviderModelDefinition[] = [
  withModelCapabilities('llama3.2'),
];

export const STATIC_PROVIDER_MODELS: Record<
  typeof ProviderId.OPENAI | typeof ProviderId.ANTHROPIC,
  ProviderModelDefinition[]
> = {
  [ProviderId.OPENAI]: OPENAI_MODELS,
  [ProviderId.ANTHROPIC]: ANTHROPIC_MODELS,
};

export const withLiveModelCapabilities = withModelCapabilities;
