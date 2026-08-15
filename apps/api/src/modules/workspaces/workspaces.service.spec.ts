import { Test, TestingModule } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import {
  DEFAULT_WORKSPACE_ID,
  DEFAULT_WORKSPACE_NAME,
} from './constants/default-workspace.constants';
import { Workspace } from './entities/workspace.entity';
import { ProblemDetailsException } from './exceptions/problem.exception';
import { WorkspacesService } from './workspaces.service';

describe('WorkspacesService', () => {
  let service: WorkspacesService;
  let repository: jest.Mocked<Repository<Workspace>>;

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        WorkspacesService,
        {
          provide: getRepositoryToken(Workspace),
          useValue: {
            findOne: jest.fn(),
            find: jest.fn(),
            count: jest.fn(),
            create: jest.fn(),
            save: jest.fn(),
          },
        },
      ],
    }).compile();

    service = module.get(WorkspacesService);
    repository = module.get(getRepositoryToken(Workspace));
  });

  it('returns the deterministic default workspace when present', async () => {
    const workspace = {
      id: DEFAULT_WORKSPACE_ID,
      name: DEFAULT_WORKSPACE_NAME,
      createdAt: new Date(),
      updatedAt: new Date(),
    };
    repository.findOne.mockResolvedValue(workspace);

    await expect(service.getCurrent()).resolves.toBe(workspace);
  });

  it('fails loudly when no workspace exists', async () => {
    repository.findOne.mockResolvedValue(null);
    repository.find.mockResolvedValue([]);

    await expect(service.getCurrent()).rejects.toBeInstanceOf(
      ProblemDetailsException,
    );
  });

  it('creates the default workspace only when the table is empty', async () => {
    repository.findOne.mockResolvedValue(null);
    repository.count.mockResolvedValue(0);
    const created = {
      id: DEFAULT_WORKSPACE_ID,
      name: DEFAULT_WORKSPACE_NAME,
    } as Workspace;
    repository.create.mockReturnValue(created);
    repository.save.mockResolvedValue(created);

    await expect(service.ensureDefaultWorkspace()).resolves.toBe(created);
    expect(repository.create).toHaveBeenCalledWith({
      id: DEFAULT_WORKSPACE_ID,
      name: DEFAULT_WORKSPACE_NAME,
    });
  });

  it('refuses to create default workspace when others already exist', async () => {
    repository.findOne.mockResolvedValue(null);
    repository.count.mockResolvedValue(2);

    await expect(service.ensureDefaultWorkspace()).rejects.toBeInstanceOf(
      ProblemDetailsException,
    );
  });
});
