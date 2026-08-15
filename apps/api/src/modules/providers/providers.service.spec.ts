import { ConfigService } from '@nestjs/config';
import { Test, TestingModule } from '@nestjs/testing';
import { PROVIDER_ENV } from './constants/providers.constants';
import { ProvidersService } from './providers.service';

describe('ProvidersService', () => {
  let service: ProvidersService;
  let configService: jest.Mocked<ConfigService>;

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        ProvidersService,
        {
          provide: ConfigService,
          useValue: {
            get: jest.fn(),
          },
        },
      ],
    }).compile();

    service = module.get(ProvidersService);
    configService = module.get(ConfigService);
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('lists configured OpenAI and Anthropic providers from env', async () => {
    configService.get.mockImplementation((key: string) => {
      if (key === PROVIDER_ENV.OPENAI_API_KEY) return 'openai-key';
      if (key === PROVIDER_ENV.ANTHROPIC_API_KEY) return 'anthropic-key';
      return undefined;
    });

    const result = await service.listProviders();

    expect(result.providers.map((provider) => provider.id)).toEqual([
      'openai',
      'anthropic',
      'ollama',
    ]);
    const openai = result.providers.find(
      (provider) => provider.id === 'openai',
    );
    const anthropic = result.providers.find(
      (provider) => provider.id === 'anthropic',
    );
    expect(openai?.models.map((model) => model.id)).toEqual([
      'gpt-5',
      'gpt-5-mini',
      'gpt-5-nano',
      'gpt-4.1',
      'gpt-4.1-mini',
    ]);
    expect(
      openai?.models.find((model) => model.id === 'gpt-5')?.supportsTemperature,
    ).toBe(false);
    expect(anthropic?.models.map((model) => model.id)).toEqual([
      'claude-opus-4-20250514',
      'claude-sonnet-4-20250514',
      'claude-sonnet-4-5-20250929',
      'claude-haiku-4-5-20251001',
    ]);
    expect(
      result.providers
        .filter((provider) => provider.id !== 'ollama')
        .every((provider) => provider.configured),
    ).toBe(true);
    expect(
      result.providers.every((provider) => provider.models.length > 0),
    ).toBe(true);
  });

  it('marks Ollama unavailable without failing the provider catalog', async () => {
    configService.get.mockImplementation((key: string) => {
      if (key === PROVIDER_ENV.OLLAMA_BASE_URL)
        return 'http://ollama.local:11434';
      return undefined;
    });

    jest
      .spyOn(global, 'fetch')
      .mockRejectedValue(
        Object.assign(new Error('Timed out'), { name: 'TimeoutError' }),
      );

    const result = await service.listProviders();
    expect(
      result.providers.find((provider) => provider.id === 'ollama'),
    ).toEqual(
      expect.objectContaining({
        configured: false,
        models: [
          expect.objectContaining({
            id: 'llama3.2',
            supportsTemperature: true,
          }),
        ],
      }),
    );
  });

  it('prefers a configured provider and model when resolving chat', async () => {
    configService.get.mockImplementation((key: string) => {
      if (key === PROVIDER_ENV.OPENAI_API_KEY) return 'openai-key';
      if (key === PROVIDER_ENV.ANTHROPIC_API_KEY) return 'anthropic-key';
      return undefined;
    });
    const catalog = await service.listProviders();
    const openai = catalog.providers.find((provider) => provider.id === 'openai');
    const target = service.resolveChatModel(catalog, 'openai', 'gpt-4.1');
    expect(target?.provider.id).toBe('openai');
    expect(target?.model.id).toBe('gpt-4.1');
    expect(service.resolveChatModel(catalog)?.model.id).toBe(
      openai?.models[0]?.id,
    );
  });

  it('never exposes fake provider on GET /providers', async () => {
    configService.get.mockImplementation((key: string) => {
      if (key === PROVIDER_ENV.NODE_ENV) return 'development';
      if (key === PROVIDER_ENV.AIOS_ENABLE_FAKE_MODEL) return 'true';
      if (key === PROVIDER_ENV.OPENAI_API_KEY) return 'openai-key';
      return undefined;
    });

    const result = await service.listProviders();

    expect(result.providers.some((provider) => provider.id === 'fake')).toBe(
      false,
    );
  });

  it('allows fake provider only when explicitly enabled outside production', () => {
    configService.get.mockImplementation((key: string) => {
      if (key === PROVIDER_ENV.NODE_ENV) return 'development';
      return undefined;
    });
    process.env.AIOS_ENABLE_FAKE_MODEL = 'true';

    expect(service.getFakeProviderModels()).toEqual([
      expect.objectContaining({ id: 'fake-deterministic' }),
    ]);

    delete process.env.AIOS_ENABLE_FAKE_MODEL;
  });

  it('rejects fake provider in production even when the flag is set', () => {
    configService.get.mockImplementation((key: string) => {
      if (key === PROVIDER_ENV.NODE_ENV) return 'production';
      return undefined;
    });
    process.env.AIOS_ENABLE_FAKE_MODEL = 'true';

    expect(() => service.assertFakeProviderAllowed()).toThrow();
    delete process.env.AIOS_ENABLE_FAKE_MODEL;
  });
});
