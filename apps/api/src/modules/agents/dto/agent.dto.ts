import {
  MemoryType,
  ModelProvider,
  type Guardrails,
  type JsonObject,
} from '@aios/shared';
import { Type } from 'class-transformer';
import {
  IsArray,
  IsIn,
  IsInt,
  IsNotEmpty,
  IsNumber,
  IsObject,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  Min,
  ValidateNested,
} from 'class-validator';

export class AgentToolConfigDto {
  @IsUUID()
  toolId!: string;

  @IsOptional()
  @IsObject()
  config?: JsonObject;
}

export class AgentVersionConfigDto {
  @IsString()
  @IsNotEmpty()
  role!: string;

  @IsString()
  @IsNotEmpty()
  goal!: string;

  @IsString()
  @IsNotEmpty()
  systemPrompt!: string;

  @IsIn(Object.values(ModelProvider))
  modelProvider!: (typeof ModelProvider)[keyof typeof ModelProvider];

  @IsString()
  @IsNotEmpty()
  modelId!: string;

  @Type(() => Number)
  @IsNumber()
  @Min(0)
  @Max(2)
  temperature!: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  maxTokens?: number;

  @IsIn(Object.values(MemoryType))
  memoryType!: (typeof MemoryType)[keyof typeof MemoryType];

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  retryMax?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  retryBackoffMs?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  timeoutSeconds?: number;

  @IsOptional()
  @IsObject()
  guardrails?: Guardrails;

  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => AgentToolConfigDto)
  tools?: AgentToolConfigDto[];
}

export class CreateAgentDto extends AgentVersionConfigDto {
  @IsString()
  @IsNotEmpty()
  name!: string;

  @IsOptional()
  @IsString()
  description?: string;
}

export class UpdateAgentDto {
  @IsOptional()
  @IsString()
  @IsNotEmpty()
  name?: string;

  @IsOptional()
  @IsString()
  description?: string | null;
}

export class CreateAgentVersionDto extends AgentVersionConfigDto {}

export class CloneAgentDto {
  @IsOptional()
  @IsString()
  @IsNotEmpty()
  name?: string;
}

export class ListAgentsQueryDto {
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  limit?: number;

  @IsOptional()
  @IsString()
  cursor?: string;
}
