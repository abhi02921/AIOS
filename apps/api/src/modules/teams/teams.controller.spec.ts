import { Test, TestingModule } from '@nestjs/testing';
import { TeamsController } from './teams.controller';
import { TeamsService } from './teams.service';

describe('TeamsController', () => {
  let controller: TeamsController;
  let service: jest.Mocked<TeamsService>;

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      controllers: [TeamsController],
      providers: [
        {
          provide: TeamsService,
          useValue: {
            list: jest.fn(),
            create: jest.fn(),
            findOne: jest.fn(),
            update: jest.fn(),
            softDelete: jest.fn(),
            setMembers: jest.fn(),
          },
        },
      ],
    }).compile();

    controller = module.get(TeamsController);
    service = module.get(TeamsService);
  });

  it('delegates member replacement to the service', async () => {
    service.setMembers.mockResolvedValue({
      id: 'team-1',
      name: 'Team',
      description: null,
      memberCount: 1,
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-01-01T00:00:00.000Z',
      supervisorConfig: {},
      members: [],
    });

    const dto = {
      members: [{ agentRef: { agentId: 'agent-1' }, role: 'pm', order: 0 }],
    };

    await controller.setMembers('team-1', dto);

    expect(service.setMembers).toHaveBeenCalledWith('team-1', dto);
  });
});
