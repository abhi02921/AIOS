import { Test, TestingModule } from '@nestjs/testing';
import { ModelChatClient } from '../providers/model-chat.client';
import { ProvidersService } from '../providers/providers.service';
import { ToolsService } from '../tools/tools.service';
import {
  AgentGenerateService,
  parseGeneratePayload,
} from './agent-generate.service';

describe('parseGeneratePayload', () => {
  it('reads a complete draft from JSON', () => {
    const parsed = parseGeneratePayload(
      JSON.stringify({
        message: 'Ready to create.',
        canCreate: true,
        draft: {
          name: 'Reviewer',
          instructions: 'Review diffs.',
          modelProvider: 'openai',
          modelId: 'gpt-4.1',
        },
      }),
    );
    expect(parsed.canCreate).toBe(true);
    expect(parsed.draft?.name).toBe('Reviewer');
  });
});

describe('AgentGenerateService', () => {
  let service: AgentGenerateService;
  let modelChatClient: { complete: jest.Mock };
  let providersService: {
    listProviders: jest.Mock;
    resolveChatModel: jest.Mock;
  };
  let toolsService: { list: jest.Mock };

  beforeEach(async () => {
    modelChatClient = { complete: jest.fn() };
    providersService = {
      listProviders: jest.fn(),
      resolveChatModel: jest.fn(),
    };
    toolsService = { list: jest.fn().mockResolvedValue({ items: [] }) };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        AgentGenerateService,
        { provide: ProvidersService, useValue: providersService },
        { provide: ToolsService, useValue: toolsService },
        { provide: ModelChatClient, useValue: modelChatClient },
      ],
    }).compile();

    service = module.get(AgentGenerateService);
  });

  it('returns a CreateAgent-compatible draft', async () => {
    const provider = {
      id: 'openai',
      name: 'OpenAI',
      configured: true,
      models: [
        {
          id: 'gpt-5',
          name: 'GPT-5',
          supportsTemperature: false,
          supportsMaxTokens: false,
        },
        {
          id: 'gpt-4.1',
          name: 'GPT-4.1',
          supportsTemperature: true,
          supportsMaxTokens: true,
        },
      ],
    };
    providersService.listProviders.mockResolvedValue({ providers: [provider] });
    providersService.resolveChatModel.mockReturnValue({
      provider,
      model: provider.models[1],
    });
    modelChatClient.complete.mockResolvedValue(
      JSON.stringify({
        message: 'I can create this reviewer now.',
        canCreate: true,
        draft: {
          name: 'Diff Reviewer',
          description: 'Reviews pull requests',
          instructions: 'Flag bugs and tests.',
          modelProvider: 'openai',
          modelId: 'gpt-4.1',
          temperature: 0.7,
          tools: [],
        },
      }),
    );

    const result = await service.generate({
      messages: [{ role: 'user', content: 'PR review agent' }],
      modelProvider: 'openai',
      modelId: 'gpt-4.1',
      draft: { name: 'Diff Reviewer', instructions: 'Keep this name.' },
    });

    expect(providersService.resolveChatModel).toHaveBeenCalledWith(
      { providers: [provider] },
      'openai',
      'gpt-4.1',
    );
    expect(modelChatClient.complete).toHaveBeenCalledWith(
      expect.objectContaining({
        provider: 'openai',
        model: 'gpt-4.1',
      }),
    );
    const system = modelChatClient.complete.mock.calls[0][0].messages[0]
      .content as string;
    expect(system).toContain('Current draft');
    expect(system).toContain('Keep this name.');

    expect(result.canCreate).toBe(true);
    expect(result.draft).toEqual(
      expect.objectContaining({
        name: 'Diff Reviewer',
        instructions: 'Flag bugs and tests.',
        modelProvider: 'openai',
        modelId: 'gpt-4.1',
        temperature: 0.7,
        memoryType: 'session',
      }),
    );
  });
});
