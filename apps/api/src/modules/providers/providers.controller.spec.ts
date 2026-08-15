import { Test, TestingModule } from '@nestjs/testing';
import { ProvidersController } from './providers.controller';
import { ProvidersService } from './providers.service';

describe('ProvidersController', () => {
  let controller: ProvidersController;
  let service: jest.Mocked<ProvidersService>;

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      controllers: [ProvidersController],
      providers: [
        {
          provide: ProvidersService,
          useValue: {
            listProviders: jest.fn(),
          },
        },
      ],
    }).compile();

    controller = module.get(ProvidersController);
    service = module.get(ProvidersService);
  });

  it('returns configured providers', async () => {
    service.listProviders.mockResolvedValue({ providers: [] });

    await expect(controller.list()).resolves.toEqual({ providers: [] });
  });
});
