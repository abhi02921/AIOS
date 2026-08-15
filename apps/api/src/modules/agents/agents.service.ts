import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, EntityManager, IsNull, Repository } from 'typeorm';
import { WorkspacesService } from '../workspaces/workspaces.service';
import { generateUuidV7 } from '../workspaces/utils/uuid.util';
import {
  buildPaginatedResponse,
  decodeCursor,
  normalizePaginationLimit,
} from '../workspaces/utils/pagination.util';
import {
  conflictProblem,
  notFoundProblem,
  validationProblem,
} from '../workspaces/exceptions/problem.exception';
import { AgentVersionsService } from './agent-versions.service';
import {
  AgentVersionConfigDto,
  CloneAgentDto,
  CreateAgentDto,
  ListAgentsQueryDto,
  UpdateAgentDto,
} from './dto/agent.dto';
import { Agent } from './entities/agent.entity';
import { AgentVersionTool } from './entities/agent-version-tool.entity';
import {
  toAgentDetailResponse,
  toAgentSummary,
  toAgentVersionResponse,
} from './mappers/agent.mapper';

@Injectable()
export class AgentsService {
  constructor(
    @InjectRepository(Agent)
    private readonly agentRepository: Repository<Agent>,
    private readonly agentVersionsService: AgentVersionsService,
    private readonly workspacesService: WorkspacesService,
    private readonly dataSource: DataSource,
  ) {}

  async create(dto: CreateAgentDto) {
    const workspaceId =
      await this.workspacesService.resolveDefaultWorkspaceId();
    return this.dataSource.transaction((manager) =>
      this.createInTransaction(manager, workspaceId, dto),
    );
  }

  async createInTransaction(
    manager: EntityManager,
    workspaceId: string,
    dto: CreateAgentDto,
  ) {
    await this.assertUniqueActiveName(manager, workspaceId, dto.name);

    const agent = manager.create(Agent, {
      id: generateUuidV7(),
      workspaceId,
      name: dto.name,
      description: dto.description ?? null,
      currentVersionId: null,
      versionCount: 0,
    });
    await manager.save(Agent, agent);

    const version = await this.agentVersionsService.createVersionInTransaction(
      manager,
      agent.id,
      dto,
    );

    const reloaded = await this.requireActiveAgent(manager, agent.id);
    const tools = await manager.find(AgentVersionTool, {
      where: { agentVersionId: version.id },
    });
    return toAgentDetailResponse(reloaded, version, tools);
  }

  async list(query: ListAgentsQueryDto) {
    const workspaceId =
      await this.workspacesService.resolveDefaultWorkspaceId();
    const limit = normalizePaginationLimit(query.limit);
    const qb = this.agentRepository
      .createQueryBuilder('agent')
      .where('agent.workspace_id = :workspaceId', { workspaceId })
      .andWhere('agent.deleted_at IS NULL')
      .orderBy('agent.created_at', 'DESC')
      .addOrderBy('agent.id', 'DESC')
      .take(limit + 1);

    if (query.cursor) {
      const cursor = decodeCursor(query.cursor);
      qb.andWhere(
        '(agent.created_at < :createdAt OR (agent.created_at = :createdAt AND agent.id < :id))',
        {
          createdAt: cursor.createdAt,
          id: cursor.id,
        },
      );
    }

    const agents = await qb.getMany();
    const page = buildPaginatedResponse(agents, limit, (agent) => ({
      id: agent.id,
      createdAt: agent.createdAt.toISOString(),
    }));

    return {
      items: page.items.map((agent) => {
        if (agent.currentVersionId == null) {
          throw validationProblem(
            `Agent ${agent.id} is missing a current version pointer`,
          );
        }
        return toAgentSummary(agent);
      }),
      nextCursor: page.nextCursor,
    };
  }

  async findOne(agentId: string) {
    const agent = await this.requireActiveAgent(
      this.dataSource.manager,
      agentId,
    );
    if (agent.currentVersionId == null) {
      throw validationProblem(
        `Agent ${agentId} has versionCount=${agent.versionCount} but no current version`,
      );
    }

    const { version, tools } =
      await this.agentVersionsService.loadCurrentVersionWithTools(
        this.dataSource.manager,
        agentId,
        agent.currentVersionId,
      );

    return toAgentDetailResponse(agent, version, tools);
  }

  async update(agentId: string, dto: UpdateAgentDto) {
    const agent = await this.requireActiveAgent(
      this.dataSource.manager,
      agentId,
    );

    if (dto.name && dto.name !== agent.name) {
      await this.assertUniqueActiveName(
        this.dataSource.manager,
        agent.workspaceId,
        dto.name,
        agentId,
      );
      agent.name = dto.name;
    }

    if (dto.description !== undefined) {
      agent.description = dto.description;
    }

    const saved = await this.agentRepository.save(agent);
    return toAgentSummary(saved);
  }

  async softDelete(agentId: string): Promise<void> {
    const agent = await this.requireActiveAgent(
      this.dataSource.manager,
      agentId,
    );
    agent.deletedAt = new Date();
    await this.agentRepository.save(agent);
  }

  async clone(agentId: string, dto: CloneAgentDto = {}) {
    const source = await this.requireActiveAgent(
      this.dataSource.manager,
      agentId,
    );
    if (source.currentVersionId == null) {
      throw validationProblem(`Agent ${agentId} has no version to clone`);
    }

    const { version, tools } =
      await this.agentVersionsService.loadCurrentVersionWithTools(
        this.dataSource.manager,
        agentId,
        source.currentVersionId,
      );

    const cloneDto: CreateAgentDto = {
      name: dto.name ?? `Copy of ${source.name}`,
      description: source.description ?? undefined,
      role: version.role ?? undefined,
      goal: version.goal ?? undefined,
      instructions: version.systemPrompt,
      modelProvider: version.modelProvider,
      modelId: version.modelId,
      temperature:
        version.temperature == null ? null : Number(version.temperature),
      maxTokens: version.maxTokens ?? undefined,
      memoryType: version.memoryType,
      retryMax: version.retryMax,
      retryBackoffMs: version.retryBackoffMs,
      timeoutSeconds: version.timeoutSeconds ?? undefined,
      guardrails: version.guardrails,
      tools: tools.map((tool) => ({
        toolId: tool.toolId,
        config: tool.config ?? {},
      })),
    };

    const created = await this.create(cloneDto);
    return {
      agentId: created.id,
      versionId: created.currentVersionId,
    };
  }

  async createVersion(agentId: string, dto: AgentVersionConfigDto) {
    await this.requireActiveAgent(this.dataSource.manager, agentId);
    const version = await this.agentVersionsService.createVersion(agentId, dto);
    const tools = await this.dataSource.manager.find(AgentVersionTool, {
      where: { agentVersionId: version.id },
    });
    return toAgentVersionResponse(version, tools);
  }

  async listVersions(agentId: string) {
    await this.requireActiveAgent(this.dataSource.manager, agentId);
    return this.agentVersionsService.listVersions(agentId);
  }

  async getVersion(agentId: string, versionNumber: number) {
    await this.requireActiveAgent(this.dataSource.manager, agentId);
    return this.agentVersionsService.getVersionByNumber(agentId, versionNumber);
  }

  async requireActiveAgent(
    manager: EntityManager,
    agentId: string,
  ): Promise<Agent> {
    const agent = await manager.findOne(Agent, {
      where: { id: agentId, deletedAt: IsNull() },
    });
    if (!agent) {
      throw notFoundProblem(`Agent ${agentId} was not found`);
    }
    return agent;
  }

  private async assertUniqueActiveName(
    manager: EntityManager,
    workspaceId: string,
    name: string,
    excludeAgentId?: string,
  ): Promise<void> {
    const qb = manager
      .createQueryBuilder(Agent, 'agent')
      .where('agent.workspace_id = :workspaceId', { workspaceId })
      .andWhere('agent.name = :name', { name })
      .andWhere('agent.deleted_at IS NULL');

    if (excludeAgentId) {
      qb.andWhere('agent.id != :excludeAgentId', { excludeAgentId });
    }

    const existing = await qb.getOne();
    if (existing) {
      throw conflictProblem(
        `An active agent named "${name}" already exists in this workspace`,
      );
    }
  }
}
