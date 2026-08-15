import { ConnectorAuthType } from '@aios/shared';
import {
  IsIn,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUrl,
  MinLength,
} from 'class-validator';

export class CreateConnectorDto {
  @IsString()
  @IsNotEmpty()
  key!: string;

  @IsString()
  @IsNotEmpty()
  name!: string;

  @IsOptional()
  @IsString()
  description?: string;

  @IsOptional()
  @IsUrl({ require_tld: false, require_protocol: true })
  mcpUrl?: string;

  @IsOptional()
  @IsIn(Object.values(ConnectorAuthType))
  authType?: (typeof ConnectorAuthType)[keyof typeof ConnectorAuthType];
}

export class UpdateConnectorDto {
  @IsOptional()
  @IsString()
  @IsNotEmpty()
  name?: string;

  @IsOptional()
  @IsString()
  description?: string | null;

  @IsOptional()
  @IsUrl({ require_tld: false, require_protocol: true })
  mcpUrl?: string | null;
}

export class ConnectConnectorDto {
  @IsOptional()
  @IsString()
  @MinLength(1)
  token?: string;

  @IsOptional()
  @IsString()
  displayName?: string;

  @IsOptional()
  @IsUrl({ require_tld: false, require_protocol: true })
  mcpUrl?: string;
}
