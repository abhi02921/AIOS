import { Transform, Type } from 'class-transformer';
import {
  ArrayNotEmpty,
  IsArray,
  IsBoolean,
  IsEnum,
  IsInt,
  IsOptional,
  IsString,
  IsUrl,
  Matches,
  Max,
  Min,
} from 'class-validator';
import { CORS_ORIGIN_PATTERN, splitCorsOrigins } from './cors-origins';
import { NodeEnvironment } from './node-environment.enum';

export { NodeEnvironment } from './node-environment.enum';

function toBoolean(value: unknown): boolean {
  if (value === true || value === 'true' || value === '1') {
    return true;
  }
  if (value === false || value === 'false' || value === '0') {
    return false;
  }
  return Boolean(value);
}

function toCorsOrigins(value: unknown): unknown {
  return typeof value === 'string' ? splitCorsOrigins(value) : value;
}

export class EnvironmentVariables {
  @IsEnum(NodeEnvironment)
  NODE_ENV: NodeEnvironment = NodeEnvironment.Development;

  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(65535)
  API_PORT = 3001;

  @IsString()
  DATABASE_URL!: string;

  @IsString()
  REDIS_URL!: string;

  @IsOptional()
  @Transform(({ value }) => toCorsOrigins(value))
  @IsArray()
  @ArrayNotEmpty()
  @IsUrl(
    {
      require_tld: false,
      require_protocol: true,
      protocols: ['http', 'https'],
      disallow_auth: true,
    },
    { each: true },
  )
  @Matches(CORS_ORIGIN_PATTERN, { each: true })
  CORS_ORIGIN?: string[];

  @IsOptional()
  @IsUrl({ require_tld: false })
  PHOENIX_COLLECTOR_ENDPOINT?: string;

  @IsOptional()
  @IsString()
  OPENAI_API_KEY?: string;

  @IsOptional()
  @IsString()
  ANTHROPIC_API_KEY?: string;

  @IsOptional()
  @IsUrl({ require_tld: false })
  OLLAMA_BASE_URL?: string;

  @Transform(({ value }) => toBoolean(value))
  @IsBoolean()
  AIOS_ENABLE_FAKE_MODEL = false;

  @IsOptional()
  @IsString()
  AIOS_HTTP_ALLOWED_HOSTS?: string;

  @Type(() => Number)
  @IsInt()
  @Min(1)
  AIOS_GUARDRAIL_MAX_STEPS = 50;

  @Type(() => Number)
  @IsInt()
  @Min(1)
  AIOS_GUARDRAIL_MAX_TOKENS = 100_000;

  @Type(() => Number)
  @Min(0)
  AIOS_GUARDRAIL_MAX_COST_USD = 2;

  @Type(() => Number)
  @IsInt()
  @Min(1)
  AIOS_GUARDRAIL_MAX_SECONDS = 600;

  @IsOptional()
  @IsString()
  WORKER_CONSUMER_NAME?: string;

  @Type(() => Number)
  @IsInt()
  @Min(1_000)
  LEASE_TTL_MS = 30_000;

  @Type(() => Number)
  @IsInt()
  @Min(1_000)
  HEARTBEAT_INTERVAL_MS = 10_000;

  @Type(() => Number)
  @IsInt()
  @Min(1_000)
  QUEUED_STALE_MS = 300_000;

  @Type(() => Number)
  @IsInt()
  @Min(1_000)
  RECONCILE_INTERVAL_MS = 60_000;

  @Type(() => Number)
  @IsInt()
  @Min(1_000)
  SWEEP_INTERVAL_MS = 30_000;

  @Type(() => Number)
  @IsInt()
  @Min(1)
  STREAM_BLOCK_MS = 5_000;

  @Type(() => Number)
  @IsInt()
  @Min(1)
  STREAM_BATCH_COUNT = 10;

  @Type(() => Number)
  @IsInt()
  @Min(1)
  MAX_EVENT_DELIVERY = 5;

  @IsOptional()
  @IsString()
  CONNECTOR_TOKEN_KEY = 'local-dev-connector-token-key';

  @IsOptional()
  @IsUrl({ require_tld: false })
  OAUTH_REDIRECT_URL = 'http://localhost:3001/api/v1/connectors/oauth/callback';

  @IsOptional()
  @IsString()
  GITHUB_OAUTH_CLIENT_ID?: string;

  @IsOptional()
  @IsString()
  GITHUB_OAUTH_CLIENT_SECRET?: string;

  @IsOptional()
  @IsString()
  SLACK_OAUTH_CLIENT_ID?: string;

  @IsOptional()
  @IsString()
  SLACK_OAUTH_CLIENT_SECRET?: string;
}
