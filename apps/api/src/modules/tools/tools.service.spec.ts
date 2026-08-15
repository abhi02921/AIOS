import { Test, TestingModule } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { HTTP_REQUEST_TOOL_KEY } from './constants/tools.constants';
import { Tool } from './entities/tool.entity';
import { ToolsService } from './tools.service';

describe('ToolsService', () => {
  let service: ToolsService;
  let toolRepository: jest.Mocked<Repository<Tool>>;

  const httpTool: Tool = {
    id: 'tool-1',
    key: HTTP_REQUEST_TOOL_KEY,
    name: 'HTTP Request',
    description: 'Safe HTTP tool',
    kind: 'http' as const,
    connectorId: null,
    configSchema: {
      type: 'object',
      required: ['method', 'url'],
      additionalProperties: false,
      properties: {
        method: { type: 'string', enum: ['GET', 'POST'] },
        url: { type: 'string', minLength: 1 },
      },
    },
    createdAt: new Date('2026-01-01T00:00:00.000Z'),
  };

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        ToolsService,
        {
          provide: getRepositoryToken(Tool),
          useValue: {
            find: jest.fn(),
            findOne: jest.fn(),
          },
        },
      ],
    }).compile();

    service = module.get(ToolsService);
    toolRepository = module.get(getRepositoryToken(Tool));
  });

  it('lists seeded safe tools from the catalog', async () => {
    toolRepository.find.mockResolvedValue([httpTool]);

    const result = await service.list();

    expect(result.items).toHaveLength(1);
    expect(result.items[0]?.key).toBe(HTTP_REQUEST_TOOL_KEY);
    expect(result.items[0]?.configSchema).toBeDefined();
  });

  it('validates tool configs against the stored schema', async () => {
    toolRepository.findOne.mockResolvedValue(httpTool);

    await expect(
      service.validateConfig('tool-1', {
        method: 'GET',
        url: 'https://example.com',
      }),
    ).resolves.toBeUndefined();
  });

  it('skips required fields when attaching agent-bound defaults', async () => {
    toolRepository.findOne.mockResolvedValue(httpTool);

    await expect(
      service.validateConfig('tool-1', {}, { requireRequired: false }),
    ).resolves.toBeUndefined();
  });

  it('fails loud on invalid tool configs', async () => {
    toolRepository.findOne.mockResolvedValue(httpTool);

    await expect(
      service.validateConfig('tool-1', { method: 'GET' }),
    ).rejects.toMatchObject({ response: { status: 422 } });
  });

  it('exposes a catalog snapshot for run resolution', async () => {
    toolRepository.find.mockResolvedValue([httpTool]);

    const snapshot = await service.getCatalogSnapshot();

    expect(snapshot.schemaVersion).toBe('1.0');
    expect(snapshot.tools).toHaveLength(1);
    expect(snapshot.tools[0]?.key).toBe(HTTP_REQUEST_TOOL_KEY);
  });
});
