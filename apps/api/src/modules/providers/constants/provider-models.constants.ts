import { ProviderId } from './providers.constants';

export interface ProviderModelDefinition {
  id: string;
  name: string;
}

export const OPENAI_MODELS: ProviderModelDefinition[] = [
  { id: 'gpt-4.1', name: 'GPT-4.1' },
  { id: 'gpt-4.1-mini', name: 'GPT-4.1 Mini' },
  { id: 'gpt-4o', name: 'GPT-4o' },
  { id: 'gpt-4o-mini', name: 'GPT-4o Mini' },
];

export const ANTHROPIC_MODELS: ProviderModelDefinition[] = [
  { id: 'claude-sonnet-4-20250514', name: 'Claude Sonnet 4' },
  { id: 'claude-3-7-sonnet-20250219', name: 'Claude 3.7 Sonnet' },
  { id: 'claude-3-5-haiku-20241022', name: 'Claude 3.5 Haiku' },
];

export const FAKE_MODELS: ProviderModelDefinition[] = [
  { id: 'fake-deterministic', name: 'Fake Deterministic Model' },
];

export const STATIC_PROVIDER_MODELS: Record<
  typeof ProviderId.OPENAI | typeof ProviderId.ANTHROPIC,
  ProviderModelDefinition[]
> = {
  [ProviderId.OPENAI]: OPENAI_MODELS,
  [ProviderId.ANTHROPIC]: ANTHROPIC_MODELS,
};
