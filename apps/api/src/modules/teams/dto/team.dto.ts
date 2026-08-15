import type { JsonObject } from '@aios/shared';
import { Type } from 'class-transformer';
import {
  IsArray,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  Min,
  ValidateNested,
} from 'class-validator';
import { SupervisorStrategy } from '../constants/teams.constants';

export class ListTeamsQueryDto {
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

export class SupervisorConfigDto {
  @IsOptional()
  @IsUUID()
  agentId?: string;

  @IsOptional()
  @IsUUID()
  agentVersionId?: string;

  @IsOptional()
  @IsString()
  @IsNotEmpty()
  strategy?: (typeof SupervisorStrategy)[keyof typeof SupervisorStrategy];

  @IsOptional()
  @IsString()
  prompt?: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  maxTurns?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  retryMax?: number;
}

export class CreateTeamDto {
  @IsString()
  @IsNotEmpty()
  name!: string;

  @IsOptional()
  @IsString()
  description?: string;

  @IsOptional()
  @ValidateNested()
  @Type(() => SupervisorConfigDto)
  supervisorConfig?: SupervisorConfigDto;
}

export class UpdateTeamDto {
  @IsOptional()
  @IsString()
  @IsNotEmpty()
  name?: string;

  @IsOptional()
  @IsString()
  description?: string | null;

  @IsOptional()
  @ValidateNested()
  @Type(() => SupervisorConfigDto)
  supervisorConfig?: SupervisorConfigDto;
}

export class AgentRefDto {
  @IsUUID()
  agentId!: string;

  @IsOptional()
  @IsUUID()
  agentVersionId?: string;
}

export class TeamMemberInputDto {
  @ValidateNested()
  @Type(() => AgentRefDto)
  agentRef!: AgentRefDto;

  @IsString()
  @IsNotEmpty()
  role!: string;

  @Type(() => Number)
  @IsInt()
  @Min(0)
  order!: number;
}

export class SetTeamMembersDto {
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => TeamMemberInputDto)
  members!: TeamMemberInputDto[];
}

export type SupervisorConfigPayload = JsonObject & {
  agentId?: string;
  agentVersionId?: string;
  strategy?: string;
  prompt?: string;
  maxTurns?: number;
  retryMax?: number;
  supervisorAgentVersionId?: string;
};
