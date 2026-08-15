import {
  GRAPH_SPEC_SCHEMA_VERSION,
  NodeType,
  type GraphSpec,
} from '@aios/shared';
import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, EntityManager, IsNull, Repository } from 'typeorm';
import { WorkspacesService } from '../workspaces/workspaces.service';
import { generateUuidV7 } from '../workspaces/utils/uuid.util';
import {
  buildPaginatedResponse,
  decodeCursor,
} from '../workspaces/utils/pagination.util';
import {
  conflictProblem,
  notFoundProblem,
  validationProblem,
} from '../workspaces/exceptions/problem.exception';
import { findTriggerNode } from '../runs/resolved-spec.builder';
import {
  CreateWorkflowDto,
  CreateWorkflowVersionDto,
  ImportWorkflowDto,
  ListWorkflowsQueryDto,
  UpdateWorkflowDto,
} from './dto/workflow.dto';
import { Workflow } from './entities/workflow.entity';
import { WorkflowVersion } from './entities/workflow-version.entity';
import { GraphValidatorService } from './graph-validator.service';
import { graphValidationProblem } from './exceptions/graph-validation.exception';
import {
  toWorkflowDetail,
  toWorkflowExportBundle,
  toWorkflowSummary,
  toWorkflowVersionDetail,
  toWorkflowVersionSummary,
  type TriggerSchemaResponse,
  type WorkflowExportBundle,
} from './mappers/workflow.mapper';

@Injectable()
export class WorkflowsService {
  constructor(
    @InjectRepository(Workflow)
    private readonly workflowRepository: Repository<Workflow>,
    @InjectRepository(WorkflowVersion)
    private readonly workflowVersionRepository: Repository<WorkflowVersion>,
    private readonly graphValidator: GraphValidatorService,
    private readonly workspacesService: WorkspacesService,
    private readonly dataSource: DataSource,
  ) {}

  async create(dto: CreateWorkflowDto) {
    const workspaceId =
      await this.workspacesService.resolveDefaultWorkspaceId();
    const { graphSpec, ...meta } = dto;
    if (graphSpec) {
      const created = await this.dataSource.transaction((manager) =>
        this.createWithInitialVersionInTransaction(
          manager,
          workspaceId,
          meta,
          graphSpec,
        ),
      );
      return this.findOne(created.workflowId);
    }
    const workflow = await this.createInTransaction(
      this.dataSource.manager,
      workspaceId,
      meta,
    );
    return toWorkflowSummary(workflow);
  }

  async createInTransaction(
    manager: EntityManager,
    workspaceId: string,
    dto: CreateWorkflowDto,
  ): Promise<Workflow> {
    await this.assertUniqueActiveName(manager, workspaceId, dto.name);

    const workflow = manager.create(Workflow, {
      id: generateUuidV7(),
      workspaceId,
      name: dto.name,
      description: dto.description ?? null,
      currentVersionId: null,
      versionCount: 0,
      runCount: 0,
    });

    return manager.save(Workflow, workflow);
  }

  async createWithInitialVersionInTransaction(
    manager: EntityManager,
    workspaceId: string,
    dto: CreateWorkflowDto,
    graphSpec: GraphSpec,
  ): Promise<{ workflowId: string; versionId: string }> {
    await this.graphValidator.validateOrThrow(
      graphSpec,
      workspaceId,
      undefined,
      manager,
    );

    const workflow = await this.createInTransaction(manager, workspaceId, dto);
    const version = await this.createVersionInTransaction(
      manager,
      workflow.id,
      graphSpec,
      workflow.versionCount,
    );

    return { workflowId: workflow.id, versionId: version.id };
  }

  async list(query: ListWorkflowsQueryDto) {
    const workspaceId =
      await this.workspacesService.resolveDefaultWorkspaceId();
    const limit = query.limit ?? 20;
    const qb = this.workflowRepository
      .createQueryBuilder('workflow')
      .where('workflow.workspace_id = :workspaceId', { workspaceId })
      .andWhere('workflow.deleted_at IS NULL')
      .orderBy('workflow.created_at', 'DESC')
      .addOrderBy('workflow.id', 'DESC')
      .take(limit + 1);

    if (query.cursor) {
      try {
        const cursor = decodeCursor(query.cursor);
        qb.andWhere(
          '(workflow.created_at < :createdAt OR (workflow.created_at = :createdAt AND workflow.id < :id))',
          {
            createdAt: cursor.createdAt,
            id: cursor.id,
          },
        );
      } catch {
        throw validationProblem('Invalid pagination cursor');
      }
    }

    const workflows = await qb.getMany();
    const page = buildPaginatedResponse(workflows, limit, (workflow) => ({
      id: workflow.id,
      createdAt: workflow.createdAt.toISOString(),
    }));

    return {
      items: page.items.map((workflow) => toWorkflowSummary(workflow)),
      nextCursor: page.nextCursor,
    };
  }

  async findOne(workflowId: string) {
    const workflow = await this.requireActiveWorkflow(
      this.dataSource.manager,
      workflowId,
    );

    let currentVersion: WorkflowVersion | null = null;
    if (workflow.currentVersionId) {
      currentVersion = await this.workflowVersionRepository.findOne({
        where: { id: workflow.currentVersionId, workflowId },
      });
    }

    return toWorkflowDetail(workflow, currentVersion);
  }

  async update(workflowId: string, dto: UpdateWorkflowDto) {
    const workflow = await this.requireActiveWorkflow(
      this.dataSource.manager,
      workflowId,
    );

    if (dto.name && dto.name !== workflow.name) {
      await this.assertUniqueActiveName(
        this.dataSource.manager,
        workflow.workspaceId,
        dto.name,
        workflowId,
      );
      workflow.name = dto.name;
    }

    if (dto.description !== undefined) {
      workflow.description = dto.description;
    }

    const saved = await this.workflowRepository.save(workflow);
    return toWorkflowSummary(saved);
  }

  async softDelete(workflowId: string): Promise<void> {
    const workflow = await this.requireActiveWorkflow(
      this.dataSource.manager,
      workflowId,
    );
    workflow.deletedAt = new Date();
    await this.workflowRepository.save(workflow);
  }

  async createVersion(workflowId: string, dto: CreateWorkflowVersionDto) {
    return this.dataSource.transaction(async (manager) => {
      const workflow = await this.requireActiveWorkflow(manager, workflowId);

      if (dto.baseVersionNumber !== workflow.versionCount) {
        throw conflictProblem(
          `Workflow ${workflowId} baseVersionNumber ${dto.baseVersionNumber} does not match current versionCount ${workflow.versionCount}`,
        );
      }

      await this.graphValidator.validateOrThrow(
        dto.graphSpec,
        workflow.workspaceId,
        `/workflows/${workflowId}/versions`,
        manager,
      );

      const version = await this.createVersionInTransaction(
        manager,
        workflowId,
        dto.graphSpec,
        workflow.versionCount,
      );

      return toWorkflowVersionDetail(version);
    });
  }

  async listVersions(workflowId: string) {
    await this.requireActiveWorkflow(this.dataSource.manager, workflowId);
    const versions = await this.workflowVersionRepository.find({
      where: { workflowId },
      order: { versionNumber: 'DESC' },
    });
    return versions.map((version) => toWorkflowVersionSummary(version));
  }

  async getVersion(workflowId: string, versionNumber: number) {
    await this.requireActiveWorkflow(this.dataSource.manager, workflowId);
    const version = await this.workflowVersionRepository.findOne({
      where: { workflowId, versionNumber },
    });
    if (!version) {
      throw notFoundProblem(
        `Workflow ${workflowId} version ${versionNumber} was not found`,
      );
    }
    return toWorkflowVersionDetail(version);
  }

  async validate(workflowId: string, graphSpec: GraphSpec) {
    const workflow = await this.requireActiveWorkflow(
      this.dataSource.manager,
      workflowId,
    );
    return this.graphValidator.validate(graphSpec, workflow.workspaceId);
  }

  async exportWorkflow(workflowId: string): Promise<WorkflowExportBundle> {
    const workflow = await this.requireActiveWorkflow(
      this.dataSource.manager,
      workflowId,
    );
    if (!workflow.currentVersionId) {
      throw validationProblem(
        `Workflow ${workflowId} has no saved version to export`,
      );
    }

    const version = await this.workflowVersionRepository.findOne({
      where: { id: workflow.currentVersionId, workflowId },
    });
    if (!version) {
      throw notFoundProblem(
        `Current version ${workflow.currentVersionId} for workflow ${workflowId} was not found`,
      );
    }

    return toWorkflowExportBundle(workflow, version);
  }

  async importWorkflow(dto: ImportWorkflowDto) {
    const workspaceId =
      await this.workspacesService.resolveDefaultWorkspaceId();

    const structural = await this.graphValidator.validate(
      dto.graphSpec,
      workspaceId,
    );
    if (!structural.valid) {
      throw graphValidationProblem(
        structural.errors[0]?.message ?? 'Import graph validation failed',
        '/workflows/import',
        structural.errors,
      );
    }

    const existing = await this.graphValidator.resolveExistingReferences(
      dto.graphSpec,
      workspaceId,
    );

    const unresolved = this.graphValidator.listUnresolvedReferences(
      dto.graphSpec,
      existing.agents,
      existing.teams,
      existing.tools,
    );
    if (unresolved.length > 0) {
      throw graphValidationProblem(
        'Import references entities that do not exist',
        '/workflows/import',
        unresolved,
      );
    }

    return this.dataSource.transaction(async (manager) => {
      const result = await this.createWithInitialVersionInTransaction(
        manager,
        workspaceId,
        {
          name: dto.meta.name,
          description: dto.meta.description ?? undefined,
        },
        dto.graphSpec,
      );
      return result;
    });
  }

  async getTriggerSchema(workflowId: string): Promise<TriggerSchemaResponse> {
    const workflow = await this.requireActiveWorkflow(
      this.dataSource.manager,
      workflowId,
    );
    if (!workflow.currentVersionId) {
      throw validationProblem(
        `Workflow ${workflowId} has no saved version for trigger schema lookup`,
      );
    }

    const version = await this.workflowVersionRepository.findOne({
      where: { id: workflow.currentVersionId, workflowId },
    });
    if (!version) {
      throw notFoundProblem(
        `Current version ${workflow.currentVersionId} for workflow ${workflowId} was not found`,
      );
    }

    const trigger = findTriggerNode(version.graphSpec);
    if (!trigger || trigger.type !== NodeType.TRIGGER) {
      throw validationProblem(
        `Workflow ${workflowId} current version is missing a trigger node`,
      );
    }

    return {
      workflowId: workflow.id,
      name: workflow.name,
      description: workflow.description,
      schemaVersion: version.schemaVersion,
      inputSchema: trigger.properties.inputSchema,
    };
  }

  async requireActiveWorkflow(
    manager: EntityManager,
    workflowId: string,
  ): Promise<Workflow> {
    const workflow = await manager.findOne(Workflow, {
      where: { id: workflowId, deletedAt: IsNull() },
    });
    if (!workflow) {
      throw notFoundProblem(`Workflow ${workflowId} was not found`);
    }
    return workflow;
  }

  async createVersionInTransaction(
    manager: EntityManager,
    workflowId: string,
    graphSpec: GraphSpec,
    expectedVersionCount: number,
  ): Promise<WorkflowVersion> {
    await manager.query(`SELECT pg_advisory_xact_lock(hashtext($1))`, [
      `workflows:${workflowId}`,
    ]);

    const versionNumber = expectedVersionCount + 1;
    const version = manager.create(WorkflowVersion, {
      id: generateUuidV7(),
      workflowId,
      versionNumber,
      graphSpec,
      schemaVersion: graphSpec.schemaVersion ?? GRAPH_SPEC_SCHEMA_VERSION,
      createdBy: null,
    });

    return manager.save(WorkflowVersion, version);
  }

  remapGraphSpecReferences(
    graphSpec: GraphSpec,
    agentIdMap: ReadonlyMap<string, string>,
    teamIdMap: ReadonlyMap<string, string>,
  ): GraphSpec {
    return {
      ...graphSpec,
      nodes: graphSpec.nodes.map((node) => {
        if (node.type === NodeType.AGENT) {
          const mappedAgentId = agentIdMap.get(
            node.properties.agentRef.agentId,
          );
          if (!mappedAgentId) {
            throw validationProblem(
              `Template graph references unknown agent key "${node.properties.agentRef.agentId}"`,
            );
          }
          return {
            ...node,
            properties: {
              ...node.properties,
              agentRef: {
                ...node.properties.agentRef,
                agentId: mappedAgentId,
              },
            },
          };
        }

        if (node.type === NodeType.TEAM) {
          const mappedTeamId = teamIdMap.get(node.properties.teamRef.teamId);
          if (!mappedTeamId) {
            throw validationProblem(
              `Template graph references unknown team key "${node.properties.teamRef.teamId}"`,
            );
          }
          return {
            ...node,
            properties: {
              ...node.properties,
              teamRef: {
                ...node.properties.teamRef,
                teamId: mappedTeamId,
              },
            },
          };
        }

        return node;
      }),
    };
  }

  private async assertUniqueActiveName(
    manager: EntityManager,
    workspaceId: string,
    name: string,
    excludeWorkflowId?: string,
  ): Promise<void> {
    const qb = manager
      .createQueryBuilder(Workflow, 'workflow')
      .where('workflow.workspace_id = :workspaceId', { workspaceId })
      .andWhere('workflow.name = :name', { name })
      .andWhere('workflow.deleted_at IS NULL');

    if (excludeWorkflowId) {
      qb.andWhere('workflow.id != :excludeWorkflowId', { excludeWorkflowId });
    }

    const existing = await qb.getOne();
    if (existing) {
      throw conflictProblem(
        `An active workflow named "${name}" already exists in this workspace`,
      );
    }
  }
}
