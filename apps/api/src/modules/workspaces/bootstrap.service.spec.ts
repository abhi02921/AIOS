import { Test, TestingModule } from '@nestjs/testing';
import { BootstrapService } from './bootstrap.service';
import { WorkspacesService } from './workspaces.service';

describe('BootstrapService', () => {
  it('ensures the default workspace on module init', async () => {
    const workspacesService = {
      ensureDefaultWorkspace: jest.fn().mockResolvedValue({
        id: 'ws-1',
        name: 'Default',
      }),
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        BootstrapService,
        { provide: WorkspacesService, useValue: workspacesService },
      ],
    }).compile();

    const bootstrap = module.get(BootstrapService);
    await bootstrap.onModuleInit();

    expect(workspacesService.ensureDefaultWorkspace).toHaveBeenCalledTimes(1);
  });
});
