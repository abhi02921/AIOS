import { Test, TestingModule } from '@nestjs/testing';
import { ToolsController } from './tools.controller';
import { ToolsService } from './tools.service';

describe('ToolsController', () => {
  let controller: ToolsController;
  let service: jest.Mocked<ToolsService>;

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      controllers: [ToolsController],
      providers: [
        {
          provide: ToolsService,
          useValue: {
            list: jest.fn(),
            findById: jest.fn(),
            getCatalogSnapshot: jest.fn(),
          },
        },
      ],
    }).compile();

    controller = module.get(ToolsController);
    service = module.get(ToolsService);
  });

  it('returns the catalog snapshot endpoint payload', async () => {
    service.getCatalogSnapshot.mockResolvedValue({
      schemaVersion: '1.0',
      tools: [],
    });

    await expect(controller.catalogSnapshot()).resolves.toEqual({
      schemaVersion: '1.0',
      tools: [],
    });
  });
});
