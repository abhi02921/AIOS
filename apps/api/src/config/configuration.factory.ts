import type { EnvironmentVariables } from './env.variables';
import { resolveCorsOrigins } from './cors-origins';

export interface AppConfiguration {
  nodeEnv: EnvironmentVariables['NODE_ENV'];
  port: number;
  database: {
    url: string;
  };
  redis: {
    url: string;
  };
  cors: {
    origins: string[];
  };
  phoenix: {
    collectorEndpoint?: string;
  };
  providers: {
    openaiApiKey?: string;
    anthropicApiKey?: string;
    ollamaBaseUrl?: string;
    enableFakeModel: boolean;
  };
  http: {
    allowedHosts?: string;
  };
  guardrails: {
    maxSteps: number;
    maxTokens: number;
    maxCostUsd: number;
    maxSeconds: number;
  };
  worker: {
    consumerName?: string;
  };
  lease: {
    ttlMs: number;
    heartbeatIntervalMs: number;
  };
  reconciliation: {
    queuedStaleMs: number;
    intervalMs: number;
  };
  streams: {
    sweepIntervalMs: number;
    blockMs: number;
    batchCount: number;
    maxEventDelivery: number;
  };
  connectors: {
    tokenKey: string;
    redirectUrl: string;
    githubClientId?: string;
    githubClientSecret?: string;
    slackClientId?: string;
    slackClientSecret?: string;
  };
}

export function buildAppConfiguration(
  env: EnvironmentVariables,
): AppConfiguration {
  return {
    nodeEnv: env.NODE_ENV,
    port: env.API_PORT,
    database: {
      url: env.DATABASE_URL,
    },
    redis: {
      url: env.REDIS_URL,
    },
    cors: {
      origins: resolveCorsOrigins(env.CORS_ORIGIN),
    },
    phoenix: {
      collectorEndpoint: env.PHOENIX_COLLECTOR_ENDPOINT,
    },
    providers: {
      openaiApiKey: env.OPENAI_API_KEY,
      anthropicApiKey: env.ANTHROPIC_API_KEY,
      ollamaBaseUrl: env.OLLAMA_BASE_URL,
      enableFakeModel: env.AIOS_ENABLE_FAKE_MODEL,
    },
    http: {
      allowedHosts: env.AIOS_HTTP_ALLOWED_HOSTS,
    },
    guardrails: {
      maxSteps: env.AIOS_GUARDRAIL_MAX_STEPS,
      maxTokens: env.AIOS_GUARDRAIL_MAX_TOKENS,
      maxCostUsd: env.AIOS_GUARDRAIL_MAX_COST_USD,
      maxSeconds: env.AIOS_GUARDRAIL_MAX_SECONDS,
    },
    worker: {
      consumerName: env.WORKER_CONSUMER_NAME,
    },
    lease: {
      ttlMs: env.LEASE_TTL_MS,
      heartbeatIntervalMs: env.HEARTBEAT_INTERVAL_MS,
    },
    reconciliation: {
      queuedStaleMs: env.QUEUED_STALE_MS,
      intervalMs: env.RECONCILE_INTERVAL_MS,
    },
    streams: {
      sweepIntervalMs: env.SWEEP_INTERVAL_MS,
      blockMs: env.STREAM_BLOCK_MS,
      batchCount: env.STREAM_BATCH_COUNT,
      maxEventDelivery: env.MAX_EVENT_DELIVERY,
    },
    connectors: {
      tokenKey: env.CONNECTOR_TOKEN_KEY,
      redirectUrl: env.OAUTH_REDIRECT_URL,
      githubClientId: env.GITHUB_OAUTH_CLIENT_ID,
      githubClientSecret: env.GITHUB_OAUTH_CLIENT_SECRET,
      slackClientId: env.SLACK_OAUTH_CLIENT_ID,
      slackClientSecret: env.SLACK_OAUTH_CLIENT_SECRET,
    },
  };
}
