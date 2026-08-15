import { IsObject, IsUUID } from 'class-validator';
import type { JsonObject } from '@aios/shared';

export class ValidateToolConfigDto {
  @IsUUID()
  toolId!: string;

  @IsObject()
  config!: JsonObject;
}

export class GetToolParamsDto {
  @IsUUID()
  id!: string;
}
