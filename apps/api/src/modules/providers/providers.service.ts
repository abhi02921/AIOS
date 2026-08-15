import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { internalProblem } from '../workspaces/exceptions/problem.exception';
import {
  ANTHROPIC_MODELS,
  FAKE_MODELS,
  OLLAMA_FALLBACK_MODELS,
  OPENAI_MODELS,
  withLiveModelCapabilities,
} from './constants/provider-models.constants';
import {
  isFakeProviderEnabled,
  isProductionEnvironment,
  OLLAMA_DEFAULT_BASE_URL,
  OLLAMA_MODELS_PATH,
  OLLAMA_REQUEST_TIMEOUT_MS,
  PROVIDER_ENV,
  PROVIDER_LABELS,
  ProviderId,
} from './constants/providers.constants';
import type {
  OllamaTagsResponse,
  ProviderModelDto,
  ProviderSummaryDto,
  ProvidersResponseDto,
} from './dto/provider.dto';

@Injectable()
export class ProvidersService {
  constructor(private readonly configService: ConfigService) {}

  async listProviders(): Promise<ProvidersResponseDto> {
    const providers: ProviderSummaryDto[] = [
      this.buildStaticProvider(
        ProviderId.OPENAI,
        OPENAI_MODELS,
        this.isOpenAiConfigured(),
      ),
      this.buildStaticProvider(
        ProviderId.ANTHROPIC,
        ANTHROPIC_MODELS,
        this.isAnthropicConfigured(),
      ),
    ];

    const ollamaBaseUrl = this.getOllamaBaseUrl();
    if (ollamaBaseUrl) {
      providers.push(await this.buildOllamaProvider(ollamaBaseUrl));
    } else {
      providers.push({
        id: ProviderId.OLLAMA,
        name: PROVIDER_LABELS[ProviderId.OLLAMA],
        configured: false,
        models: [...OLLAMA_FALLBACK_MODELS],
      });
    }

    return { providers };
  }

  firstConfiguredProvider(
    catalog: ProvidersResponseDto,
  ): ProviderSummaryDto | null {
    return catalog.providers.find((provider) => provider.configured) ?? null;
  }

  resolveChatModel(
    catalog: ProvidersResponseDto,
    preferredProvider?: string,
    preferredModelId?: string,
  ): { provider: ProviderSummaryDto; model: ProviderModelDto } | null {
    const configured = catalog.providers.filter(
      (provider) => provider.configured && provider.models.length > 0,
    );
    if (configured.length === 0) {
      return null;
    }
    const provider =
      configured.find((item) => item.id === preferredProvider) ?? configured[0];
    const model =
      provider.models.find((item) => item.id === preferredModelId) ??
      provider.models[0];
    if (!model) {
      return null;
    }
    return { provider, model };
  }

  getOpenAiApiKey(): string | null {
    return this.configService.get<string>(PROVIDER_ENV.OPENAI_API_KEY) ?? null;
  }

  getAnthropicApiKey(): string | null {
    return (
      this.configService.get<string>(PROVIDER_ENV.ANTHROPIC_API_KEY) ?? null
    );
  }

  resolveOllamaBaseUrl(): string {
    return this.getOllamaBaseUrl() ?? OLLAMA_DEFAULT_BASE_URL;
  }

  assertFakeProviderAllowed(): void {
    if (
      isProductionEnvironment(
        this.configService.get<string>(PROVIDER_ENV.NODE_ENV),
      )
    ) {
      throw internalProblem(
        'Fake model provider is not available in production environments',
      );
    }

    if (!isFakeProviderEnabled(process.env)) {
      throw internalProblem(
        'Fake model provider is disabled. Set AIOS_ENABLE_FAKE_MODEL=true in non-production environments.',
      );
    }
  }

  getFakeProviderModels(): ProviderModelDto[] {
    this.assertFakeProviderAllowed();
    return [...FAKE_MODELS];
  }

  private isOpenAiConfigured(): boolean {
    return Boolean(this.configService.get<string>(PROVIDER_ENV.OPENAI_API_KEY));
  }

  private isAnthropicConfigured(): boolean {
    return Boolean(
      this.configService.get<string>(PROVIDER_ENV.ANTHROPIC_API_KEY),
    );
  }

  private getOllamaBaseUrl(): string | null {
    const configured = this.configService.get<string>(
      PROVIDER_ENV.OLLAMA_BASE_URL,
    );
    if (configured?.trim()) {
      return configured.replace(/\/+$/, '');
    }
    return null;
  }

  private buildStaticProvider(
    providerId: typeof ProviderId.OPENAI | typeof ProviderId.ANTHROPIC,
    models: ProviderModelDto[],
    configured: boolean,
  ): ProviderSummaryDto {
    return {
      id: providerId,
      name: PROVIDER_LABELS[providerId],
      configured,
      models,
    };
  }

  private async buildOllamaProvider(
    baseUrl: string,
  ): Promise<ProviderSummaryDto> {
    try {
      const models = await this.fetchOllamaModels(baseUrl);
      return {
        id: ProviderId.OLLAMA,
        name: PROVIDER_LABELS[ProviderId.OLLAMA],
        configured: true,
        models,
      };
    } catch {
      return {
        id: ProviderId.OLLAMA,
        name: PROVIDER_LABELS[ProviderId.OLLAMA],
        configured: false,
        models: [...OLLAMA_FALLBACK_MODELS],
      };
    }
  }

  private async fetchOllamaModels(
    baseUrl: string,
  ): Promise<ProviderModelDto[]> {
    const url = `${baseUrl}${OLLAMA_MODELS_PATH}`;

    try {
      const response = await fetch(url, {
        method: 'GET',
        headers: { Accept: 'application/json' },
        signal: AbortSignal.timeout(OLLAMA_REQUEST_TIMEOUT_MS),
      });

      if (!response.ok) {
        throw internalProblem(
          `Ollama model listing failed with HTTP ${response.status} from ${url}`,
        );
      }

      const payload = (await response.json()) as OllamaTagsResponse;
      const models = payload.models ?? [];

      if (models.length === 0) {
        throw internalProblem(
          `Ollama at ${baseUrl} returned no models from ${OLLAMA_MODELS_PATH}`,
        );
      }

      return models.map((model) => {
        const id = model.name ?? model.model;
        if (!id) {
          throw internalProblem(
            `Ollama model entry at ${url} is missing a name/model identifier`,
          );
        }
        return withLiveModelCapabilities(id);
      });
    } catch (error) {
      if (error instanceof Error && error.name === 'TimeoutError') {
        throw internalProblem(
          `Timed out after ${OLLAMA_REQUEST_TIMEOUT_MS}ms fetching Ollama models from ${url}`,
        );
      }

      if (error instanceof Error && error.name === 'AbortError') {
        throw internalProblem(
          `Ollama model request aborted while fetching ${url}`,
        );
      }

      if (error instanceof Error && 'status' in error) {
        throw error;
      }

      const detail =
        error instanceof Error ? error.message : 'Unknown Ollama fetch error';
      throw internalProblem(
        `Failed to fetch Ollama models from ${url}: ${detail}`,
      );
    }
  }
}

export { OLLAMA_DEFAULT_BASE_URL };
