import {
  MemoryType,
  ModelProvider,
  type Guardrails,
  type JsonObject,
} from '@aios/shared';
import { Type } from 'class-transformer';
import {
  IsArray,
  ArrayMaxSize,
  ArrayMinSize,
  IsIn,
  IsInt,
  IsNotEmpty,
  IsNumber,
  IsObject,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  MaxLength,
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
  @IsOptional()
  @IsString()
  instructions?: string;

  @IsOptional()
  @IsString()
  systemPrompt?: string;

  @IsOptional()
  @IsString()
  role?: string;

  @IsOptional()
  @IsString()
  goal?: string;

  @IsIn(Object.values(ModelProvider))
  modelProvider!: (typeof ModelProvider)[keyof typeof ModelProvider];

  @IsString()
  @IsNotEmpty()
  modelId!: string;

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  @Max(2)
  temperature?: number | null;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  maxTokens?: number;

  @IsOptional()
  @IsIn(Object.values(MemoryType))
  memoryType?: (typeof MemoryType)[keyof typeof MemoryType];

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

export class GenerateChatMessageDto {
  @IsIn(['user', 'assistant'])
  role!: 'user' | 'assistant';

  @IsString()
  @IsNotEmpty()
  @MaxLength(8000)
  content!: string;
}

export class GenerateAgentDraftDto {
  @IsOptional()
  @IsString()
  name?: string;

  @IsOptional()
  @IsString()
  description?: string;

  @IsOptional()
  @IsString()
  instructions?: string;

  @IsOptional()
  @IsIn(Object.values(ModelProvider))
  modelProvider?: (typeof ModelProvider)[keyof typeof ModelProvider];

  @IsOptional()
  @IsString()
  modelId?: string;

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  @Max(2)
  temperature?: number | null;

  @IsOptional()
  @IsIn(Object.values(MemoryType))
  memoryType?: (typeof MemoryType)[keyof typeof MemoryType];

  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => AgentToolConfigDto)
  tools?: AgentToolConfigDto[];
}

export class GenerateAgentDto {
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(40)
  @ValidateNested({ each: true })
  @Type(() => GenerateChatMessageDto)
  messages!: GenerateChatMessageDto[];

  @IsOptional()
  @IsIn(Object.values(ModelProvider))
  modelProvider?: (typeof ModelProvider)[keyof typeof ModelProvider];

  @IsOptional()
  @IsString()
  modelId?: string;

  @IsOptional()
  @ValidateNested()
  @Type(() => GenerateAgentDraftDto)
  draft?: GenerateAgentDraftDto;
}
