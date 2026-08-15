import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, IsNull, Repository } from 'typeorm';
import { AgentsService } from '../agents/agents.service';
import { CreateAgentDto } from '../agents/dto/agent.dto';
import { CreateTeamDto } from '../teams/dto/team.dto';
import { TeamsService } from '../teams/teams.service';
import { WorkflowsService } from '../workflows/workflows.service';
import { WorkspacesService } from '../workspaces/workspaces.service';
import {
  buildPaginatedResponse,
  decodeCursor,
} from '../workspaces/utils/pagination.util';
import {
  notFoundProblem,
  validationProblem,
} from '../workspaces/exceptions/problem.exception';
import {
  InstantiateTemplateDto,
  ListTemplatesQueryDto,
} from './dto/template.dto';
import { Template } from './entities/template.entity';
import { toTemplateDetail, toTemplateSummary } from './mappers/template.mapper';
import type {
  TemplateBundle,
  TemplateBundleAgent,
} from './types/template-bundle';

@Injectable()
export class TemplatesService {
  constructor(
    @InjectRepository(Template)
    private readonly templateRepository: Repository<Template>,
    private readonly agentsService: AgentsService,
    private readonly teamsService: TeamsService,
    private readonly workflowsService: WorkflowsService,
    private readonly workspacesService: WorkspacesService,
    private readonly dataSource: DataSource,
  ) {}

  async list(query: ListTemplatesQueryDto) {
    const limit = query.limit ?? 20;
    const qb = this.templateRepository
      .createQueryBuilder('template')
      .where('template.deleted_at IS NULL')
      .orderBy('template.created_at', 'DESC')
      .addOrderBy('template.id', 'DESC')
      .take(limit + 1);

    if (query.cursor) {
      try {
        const cursor = decodeCursor(query.cursor);
        qb.andWhere(
          '(template.created_at < :createdAt OR (template.created_at = :createdAt AND template.id < :id))',
          {
            createdAt: cursor.createdAt,
            id: cursor.id,
          },
        );
      } catch {
        throw validationProblem('Invalid pagination cursor');
      }
    }

    const templates = await qb.getMany();
    const page = buildPaginatedResponse(templates, limit, (template) => ({
      id: template.id,
      createdAt: template.createdAt.toISOString(),
    }));

    return {
      items: page.items.map((template) => toTemplateSummary(template)),
      nextCursor: page.nextCursor,
    };
  }

  async findOne(templateId: string) {
    const template = await this.requireActiveTemplate(templateId);
    return toTemplateDetail(template);
  }

  async instantiate(templateId: string, dto: InstantiateTemplateDto = {}) {
    const template = await this.requireActiveTemplate(templateId);
    const bundle = this.parseBundle(template.bundle);
    const workflowName =
      dto.workflowName ??
      bundle.workflow.meta?.name ??
      `${template.name} Workflow`;

    return this.dataSource.transaction(async (manager) => {
      const workspaceId =
        await this.workspacesService.resolveDefaultWorkspaceId();

      const agentIdMap = new Map<string, string>();
      for (const agent of bundle.agents) {
        const created = await this.agentsService.createInTransaction(
          manager,
          workspaceId,
          this.toCreateAgentDto(agent, workflowName),
        );
        agentIdMap.set(agent.key, created.id);
      }

      const teamIdMap = new Map<string, string>();
      for (const team of bundle.teams ?? []) {
        const createdTeam = await this.teamsService.createInTransaction(
          manager,
          workspaceId,
          {
            name: this.toScopedName(workflowName, team.name),
            description: team.description,
            supervisorConfig:
              team.supervisorConfig as CreateTeamDto['supervisorConfig'],
          },
        );

        if (team.members.length > 0) {
          await this.teamsService.setMembersInTransaction(
            manager,
            createdTeam.id,
            {
              members: team.members.map((member) => {
                const agentId = agentIdMap.get(member.agentKey);
                if (!agentId) {
                  throw validationProblem(
                    `Template team member references unknown agent key "${member.agentKey}"`,
                  );
                }
                return {
                  agentRef: { agentId },
                  role: member.role,
                  order: member.order,
                };
              }),
            },
          );
        }

        teamIdMap.set(team.key, createdTeam.id);
      }

      const remappedGraph = this.workflowsService.remapGraphSpecReferences(
        bundle.workflow,
        agentIdMap,
        teamIdMap,
      );

      const { workflowId } =
        await this.workflowsService.createWithInitialVersionInTransaction(
          manager,
          workspaceId,
          {
            name: workflowName,
            description:
              bundle.workflow.meta?.description ??
              template.description ??
              undefined,
          },
          remappedGraph,
        );

      return { workflowId };
    });
  }

  private parseBundle(bundle: TemplateBundle): TemplateBundle {
    if (!bundle?.agents?.length || !bundle.workflow) {
      throw validationProblem('Template bundle is missing agents or workflow');
    }
    return bundle;
  }

  private toCreateAgentDto(
    agent: TemplateBundleAgent,
    workflowName: string,
  ): CreateAgentDto {
    return {
      name: this.toScopedName(workflowName, agent.name),
      description: agent.description,
      role: agent.role,
      goal: agent.goal,
      instructions: agent.instructions,
      systemPrompt: agent.systemPrompt,
      modelProvider: agent.modelProvider,
      modelId: agent.modelId,
      temperature: agent.temperature,
      maxTokens: agent.maxTokens,
      memoryType: agent.memoryType,
      retryMax: agent.retryMax,
      retryBackoffMs: agent.retryBackoffMs,
      timeoutSeconds: agent.timeoutSeconds,
      guardrails: agent.guardrails,
      tools: agent.tools?.map((tool) => ({
        toolId: tool.toolId,
        config: tool.config ?? {},
      })),
    };
  }

  private toScopedName(workflowName: string, resourceName: string): string {
    return `${workflowName}: ${resourceName}`;
  }

  private async requireActiveTemplate(templateId: string): Promise<Template> {
    const template = await this.templateRepository.findOne({
      where: { id: templateId, deletedAt: IsNull() },
    });
    if (!template) {
      throw notFoundProblem(`Template ${templateId} was not found`);
    }
    return template;
  }
}
