import { ProviderId } from '../constants/providers.constants';

export interface ProviderModelDto {
  id: string;
  name: string;
  supportsTemperature: boolean;
  supportsMaxTokens: boolean;
}

export interface ProviderSummaryDto {
  id: ProviderId;
  name: string;
  configured: boolean;
  models: ProviderModelDto[];
}

export interface ProvidersResponseDto {
  providers: ProviderSummaryDto[];
}

export interface OllamaTagsResponse {
  models?: Array<{
    name: string;
    model?: string;
  }>;
}
