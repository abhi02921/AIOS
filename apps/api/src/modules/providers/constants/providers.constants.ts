export const ProviderId = {
  OPENAI: 'openai',
  ANTHROPIC: 'anthropic',
  OLLAMA: 'ollama',
  FAKE: 'fake',
} as const;

export type ProviderId = (typeof ProviderId)[keyof typeof ProviderId];

export const OLLAMA_DEFAULT_BASE_URL = 'http://127.0.0.1:11434';
export const OLLAMA_MODELS_PATH = '/api/tags';
export const OLLAMA_REQUEST_TIMEOUT_MS = 5_000;

export const PROVIDER_ENV = {
  OPENAI_API_KEY: 'OPENAI_API_KEY',
  ANTHROPIC_API_KEY: 'ANTHROPIC_API_KEY',
  OLLAMA_BASE_URL: 'OLLAMA_BASE_URL',
  AIOS_ENABLE_FAKE_MODEL: 'AIOS_ENABLE_FAKE_MODEL',
  NODE_ENV: 'NODE_ENV',
} as const;

export const PROVIDER_LABELS: Record<
  Exclude<ProviderId, typeof ProviderId.FAKE>,
  string
> = {
  [ProviderId.OPENAI]: 'OpenAI',
  [ProviderId.ANTHROPIC]: 'Anthropic',
  [ProviderId.OLLAMA]: 'Ollama',
};

export function isProductionEnvironment(
  nodeEnv = process.env.NODE_ENV,
): boolean {
  return nodeEnv === 'production';
}

export function isFakeProviderEnabled(
  env: NodeJS.ProcessEnv = process.env,
): boolean {
  return (
    env[PROVIDER_ENV.AIOS_ENABLE_FAKE_MODEL] === 'true' &&
    !isProductionEnvironment(env[PROVIDER_ENV.NODE_ENV])
  );
}
