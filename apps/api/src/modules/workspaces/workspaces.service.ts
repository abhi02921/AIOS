import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import {
  DEFAULT_WORKSPACE_ID,
  DEFAULT_WORKSPACE_NAME,
} from './constants/default-workspace.constants';
import { Workspace } from './entities/workspace.entity';
import {
  internalProblem,
  notFoundProblem,
} from './exceptions/problem.exception';
import { generateUuidV7 } from './utils/uuid.util';

@Injectable()
export class WorkspacesService {
  constructor(
    @InjectRepository(Workspace)
    private readonly workspaceRepository: Repository<Workspace>,
  ) {}

  async findById(id: string): Promise<Workspace> {
    const workspace = await this.workspaceRepository.findOne({ where: { id } });
    if (!workspace) {
      throw notFoundProblem(`Workspace ${id} was not found`);
    }
    return workspace;
  }

  async getCurrent(): Promise<Workspace> {
    const defaultWorkspace = await this.workspaceRepository.findOne({
      where: { id: DEFAULT_WORKSPACE_ID },
    });
    if (defaultWorkspace) {
      return defaultWorkspace;
    }

    const workspaces = await this.workspaceRepository.find({
      order: { createdAt: 'ASC' },
      take: 2,
    });

    if (workspaces.length === 0) {
      throw internalProblem(
        'No workspace exists. BootstrapService must run before resolving the current workspace.',
      );
    }

    if (workspaces.length === 1) {
      return workspaces[0];
    }

    throw internalProblem(
      `Multiple workspaces exist but default workspace ${DEFAULT_WORKSPACE_ID} is missing`,
    );
  }

  async resolveDefaultWorkspaceId(): Promise<string> {
    const workspace = await this.getCurrent();
    return workspace.id;
  }

  async ensureDefaultWorkspace(): Promise<Workspace> {
    const existing = await this.workspaceRepository.findOne({
      where: { id: DEFAULT_WORKSPACE_ID },
    });
    if (existing) {
      return existing;
    }

    const count = await this.workspaceRepository.count();
    if (count > 0) {
      throw internalProblem(
        `Cannot create default workspace ${DEFAULT_WORKSPACE_ID}: other workspaces already exist`,
      );
    }

    const workspace = this.workspaceRepository.create({
      id: DEFAULT_WORKSPACE_ID,
      name: DEFAULT_WORKSPACE_NAME,
    });
    return this.workspaceRepository.save(workspace);
  }

  createWorkspaceId(): string {
    return generateUuidV7();
  }
}
