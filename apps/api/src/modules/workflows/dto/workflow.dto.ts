import type { GraphSpec, JsonObject } from '@aios/shared';
import { Type } from 'class-transformer';
import {
  ArrayMinSize,
  IsArray,
  IsIn,
  IsInt,
  IsNotEmpty,
  IsObject,
  IsOptional,
  IsString,
  Max,
  Min,
  ValidateNested,
} from 'class-validator';

export class CreateWorkflowDto {
  @IsString()
  @IsNotEmpty()
  name!: string;

  @IsOptional()
  @IsString()
  description?: string;

  @IsOptional()
  @IsObject()
  graphSpec?: GraphSpec;
}

export class UpdateWorkflowDto {
  @IsOptional()
  @IsString()
  @IsNotEmpty()
  name?: string;

  @IsOptional()
  @IsString()
  description?: string | null;
}

export class CreateWorkflowVersionDto {
  @IsObject()
  graphSpec!: GraphSpec;

  @Type(() => Number)
  @IsInt()
  @Min(0)
  baseVersionNumber!: number;
}

export class ValidateGraphSpecDto {
  @IsObject()
  graphSpec!: GraphSpec;
}

export class ImportWorkflowMetaDto {
  @IsString()
  @IsNotEmpty()
  name!: string;

  @IsOptional()
  @IsString()
  description?: string | null;
}

export class ImportWorkflowDto {
  @ValidateNested()
  @Type(() => ImportWorkflowMetaDto)
  meta!: ImportWorkflowMetaDto;

  @IsObject()
  graphSpec!: GraphSpec;

  @IsString()
  @IsNotEmpty()
  schemaVersion!: string;

  @IsOptional()
  @IsString()
  exportedAt?: string;
}

export class ListWorkflowsQueryDto {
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

export type WorkflowGraphSpecBody = JsonObject & GraphSpec;

export class GenerateWorkflowChatMessageDto {
  @IsIn(['user', 'assistant'] as const)
  role!: 'user' | 'assistant';

  @IsString()
  @IsNotEmpty()
  content!: string;
}

export class GenerateWorkflowDto {
  @IsArray()
  @ArrayMinSize(1)
  @ValidateNested({ each: true })
  @Type(() => GenerateWorkflowChatMessageDto)
  messages!: GenerateWorkflowChatMessageDto[];

  @IsOptional()
  @IsObject()
  currentGraphSpec?: GraphSpec;
}
