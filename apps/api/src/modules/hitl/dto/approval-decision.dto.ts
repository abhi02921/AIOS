import {
  IsEnum,
  IsObject,
  IsOptional,
  IsString,
  ValidateIf,
} from 'class-validator';
import { ApprovalAction, type JsonObject } from '@aios/shared';

export class ApprovalDecisionDto {
  @IsEnum(ApprovalAction)
  action!: ApprovalAction;

  @IsOptional()
  @IsString()
  comment?: string;

  @ValidateIf((dto: ApprovalDecisionDto) => dto.action === ApprovalAction.EDIT)
  @IsObject()
  editedPayload?: JsonObject;
}

export class ListApprovalsQueryDto {
  @IsOptional()
  @IsString()
  status?: string;

  @IsOptional()
  limit?: number;

  @IsOptional()
  @IsString()
  cursor?: string;
}
