import { MemoryType } from '@aios/shared';
import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { EntityManager, Repository } from 'typeorm';
import { generateUuidV7 } from '../workspaces/utils/uuid.util';
import {
  notFoundProblem,
  validationProblem,
} from '../workspaces/exceptions/problem.exception';
import { Tool } from '../tools/entities/tool.entity';
import { ToolsService } from '../tools/tools.service';
import { AgentVersionConfigDto } from './dto/agent.dto';
import { AgentVersion } from './entities/agent-version.entity';
import { AgentVersionTool } from './entities/agent-version-tool.entity';
import { toAgentVersionResponse } from './mappers/agent.mapper';
import { resolveAgentInstructions } from './utils/agent-instructions.util';

@Injectable()
export class AgentVersionsService {
  constructor(
    @InjectRepository(AgentVersion)
    private readonly agentVersionRepository: Repository<AgentVersion>,
    @InjectRepository(AgentVersionTool)
    private readonly agentVersionToolRepository: Repository<AgentVersionTool>,
    private readonly toolsService: ToolsService,
  ) {}

  async listVersions(agentId: string) {
    const versions = await this.agentVersionRepository.find({
      where: { agentId },
      order: { versionNumber: 'DESC' },
      relations: { tools: true },
    });

    return versions.map((version) =>
      toAgentVersionResponse(version, version.tools ?? []),
    );
  }

  async getVersionByNumber(agentId: string, versionNumber: number) {
    const version = await this.agentVersionRepository.findOne({
      where: { agentId, versionNumber },
      relations: { tools: true },
    });
    if (!version) {
      throw notFoundProblem(
        `Agent ${agentId} version ${versionNumber} was not found`,
      );
    }
    return toAgentVersionResponse(version, version.tools ?? []);
  }

  async getVersionById(agentId: string, versionId: string) {
    const version = await this.agentVersionRepository.findOne({
      where: { id: versionId, agentId },
      relations: { tools: true },
    });
    if (!version) {
      throw notFoundProblem(
        `Agent ${agentId} version ${versionId} was not found`,
      );
    }
    return toAgentVersionResponse(version, version.tools ?? []);
  }

  async createVersion(
    agentId: string,
    dto: AgentVersionConfigDto,
    manager?: EntityManager,
  ): Promise<AgentVersion> {
    if (manager) {
      return this.createVersionInTransaction(manager, agentId, dto);
    }

    return this.agentVersionRepository.manager.transaction((txManager) =>
      this.createVersionInTransaction(txManager, agentId, dto),
    );
  }

  async createVersionInTransaction(
    manager: EntityManager,
    agentId: string,
    dto: AgentVersionConfigDto,
  ): Promise<AgentVersion> {
    await manager.query(`SELECT pg_advisory_xact_lock(hashtext($1))`, [
      `agents:${agentId}`,
    ]);

    const versionNumber = await this.nextVersionNumber(manager, agentId);
    const version = manager.create(AgentVersion, {
      id: generateUuidV7(),
      agentId,
      versionNumber,
      role: dto.role?.trim() || null,
      goal: dto.goal?.trim() || null,
      systemPrompt: resolveAgentInstructions(dto),
      modelProvider: dto.modelProvider,
      modelId: dto.modelId,
      temperature: dto.temperature == null ? null : dto.temperature.toFixed(2),
      maxTokens: dto.maxTokens ?? null,
      memoryType: dto.memoryType ?? MemoryType.SESSION,
      retryMax: dto.retryMax ?? 2,
      retryBackoffMs: dto.retryBackoffMs ?? 0,
      timeoutSeconds: dto.timeoutSeconds ?? null,
      guardrails: dto.guardrails ?? {},
      createdBy: null,
    });

    const savedVersion = await manager.save(AgentVersion, version);
    await this.saveTools(manager, savedVersion.id, dto.tools ?? []);
    return savedVersion;
  }

  async loadCurrentVersionWithTools(
    manager: EntityManager,
    agentId: string,
    currentVersionId: string,
  ): Promise<{ version: AgentVersion; tools: AgentVersionTool[] }> {
    const version = await manager.findOne(AgentVersion, {
      where: { id: currentVersionId, agentId },
    });
    if (!version) {
      throw notFoundProblem(
        `Current version ${currentVersionId} for agent ${agentId} was not found`,
      );
    }

    const tools = await manager.find(AgentVersionTool, {
      where: { agentVersionId: version.id },
    });

    return { version, tools };
  }

  private async nextVersionNumber(
    manager: EntityManager,
    agentId: string,
  ): Promise<number> {
    const result = await manager
      .createQueryBuilder(AgentVersion, 'av')
      .select('MAX(av.versionNumber)', 'max')
      .where('av.agentId = :agentId', { agentId })
      .getRawOne<{ max: string | null }>();

    const currentMax = result?.max != null ? Number(result.max) : 0;
    if (!Number.isFinite(currentMax)) {
      throw validationProblem('Unable to determine next agent version number');
    }
    return currentMax + 1;
  }

  private async saveTools(
    manager: EntityManager,
    agentVersionId: string,
    tools: AgentVersionConfigDto['tools'],
  ): Promise<void> {
    if (!tools?.length) {
      return;
    }

    for (const tool of tools) {
      const catalog = await manager.findOne(Tool, {
        where: { id: tool.toolId },
      });
      if (!catalog) {
        throw validationProblem(`Tool ${tool.toolId} was not found`);
      }
      await this.toolsService.validateConfig(tool.toolId, tool.config ?? {}, {
        requireRequired: false,
      });
    }

    const rows = tools.map((tool) =>
      manager.create(AgentVersionTool, {
        id: generateUuidV7(),
        agentVersionId,
        toolId: tool.toolId,
        config: tool.config ?? {},
      }),
    );

    await manager.save(AgentVersionTool, rows);
  }
}
