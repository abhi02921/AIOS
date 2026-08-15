import {
  GRAPH_SPEC_SCHEMA_VERSION,
  NodeType,
  type GraphSpec,
  type ProblemFieldError,
  type ValidationResult,
} from '@aios/shared';
import { validateGraphSpec } from '@aios/shared';
import { Injectable } from '@nestjs/common';
import { DataSource, EntityManager } from 'typeorm';
import { ProblemDetailsException } from '../workspaces/exceptions/problem.exception';
import { AgentsService } from '../agents/agents.service';
import { TeamsService } from '../teams/teams.service';
import { ToolsService } from '../tools/tools.service';
import { graphValidationProblem } from './exceptions/graph-validation.exception';

export interface GraphValidationResponse {
  valid: boolean;
  errors: ProblemFieldError[];
}

@Injectable()
export class GraphValidatorService {
  constructor(
    private readonly agentsService: AgentsService,
    private readonly teamsService: TeamsService,
    private readonly toolsService: ToolsService,
    private readonly dataSource: DataSource,
  ) {}

  async validate(
    spec: GraphSpec,
    workspaceId: string,
    manager?: EntityManager,
  ): Promise<GraphValidationResponse> {
    const context = await this.buildContext(spec, workspaceId, manager);
    const result: ValidationResult = validateGraphSpec(spec, context);
    return {
      valid: result.valid,
      errors: result.errors.map((error) => this.mapError(error)),
    };
  }

  async validateOrThrow(
    spec: GraphSpec,
    workspaceId: string,
    instance?: string,
    manager?: EntityManager,
  ): Promise<void> {
    const result = await this.validate(spec, workspaceId, manager);
    if (!result.valid) {
      throw graphValidationProblem(
        result.errors[0]?.message ?? 'Graph validation failed',
        instance,
        result.errors,
      );
    }
  }

  collectReferenceIds(spec: GraphSpec): {
    agentIds: string[];
    teamIds: string[];
    toolIds: string[];
  } {
    const agentIds = new Set<string>();
    const teamIds = new Set<string>();
    const toolIds = new Set<string>();

    for (const node of spec.nodes) {
      if (node.type === NodeType.AGENT) {
        agentIds.add(node.properties.agentRef.agentId);
      }
      if (node.type === NodeType.TEAM) {
        teamIds.add(node.properties.teamRef.teamId);
      }
      if (node.type === NodeType.TOOL) {
        toolIds.add(node.properties.toolId);
      }
    }

    return {
      agentIds: [...agentIds],
      teamIds: [...teamIds],
      toolIds: [...toolIds],
    };
  }

  listUnresolvedReferences(
    spec: GraphSpec,
    existingAgents: ReadonlySet<string>,
    existingTeams: ReadonlySet<string>,
    existingTools: ReadonlySet<string>,
  ): ProblemFieldError[] {
    const errors: ProblemFieldError[] = [];
    const { agentIds, teamIds, toolIds } = this.collectReferenceIds(spec);

    for (const agentId of agentIds) {
      if (!existingAgents.has(agentId)) {
        errors.push({
          field: 'agentRef.agentId',
          message: `Referenced agent "${agentId}" does not exist.`,
        });
      }
    }
    for (const teamId of teamIds) {
      if (!existingTeams.has(teamId)) {
        errors.push({
          field: 'teamRef.teamId',
          message: `Referenced team "${teamId}" does not exist.`,
        });
      }
    }
    for (const toolId of toolIds) {
      if (!existingTools.has(toolId)) {
        errors.push({
          field: 'toolId',
          message: `Referenced tool "${toolId}" does not exist.`,
        });
      }
    }

    return errors;
  }

  async resolveExistingReferences(
    spec: GraphSpec,
    workspaceId: string,
    manager?: EntityManager,
  ): Promise<{
    agents: ReadonlySet<string>;
    teams: ReadonlySet<string>;
    tools: ReadonlySet<string>;
  }> {
    const { agentIds, teamIds, toolIds } = this.collectReferenceIds(spec);
    const [agents, teams, tools] = await Promise.all([
      this.resolveExistingAgentIds(agentIds, manager),
      this.resolveExistingTeamIds(teamIds, manager),
      this.resolveExistingToolIds(toolIds),
    ]);

    return { agents, teams, tools };
  }

  private mapError(error: ProblemFieldError): ProblemFieldError {
    return {
      ...(error.nodeId ? { nodeId: error.nodeId } : {}),
      ...(error.field ? { field: error.field } : {}),
      message: error.message,
    };
  }

  private async buildContext(
    spec: GraphSpec,
    workspaceId: string,
    manager?: EntityManager,
  ) {
    const { agentIds, teamIds, toolIds } = this.collectReferenceIds(spec);

    const [existingAgents, existingTeams, existingTools] = await Promise.all([
      this.resolveExistingAgentIds(agentIds, manager),
      this.resolveExistingTeamIds(teamIds, manager),
      this.resolveExistingToolIds(toolIds),
    ]);

    return {
      agentIds: existingAgents,
      teamIds: existingTeams,
      toolIds: existingTools,
    };
  }

  private async resolveExistingAgentIds(
    agentIds: string[],
    manager?: EntityManager,
  ): Promise<ReadonlySet<string>> {
    if (agentIds.length === 0) {
      return new Set<string>();
    }

    const existing = new Set<string>();
    const em = manager ?? this.dataSource.manager;
    for (const agentId of agentIds) {
      try {
        await this.agentsService.requireActiveAgent(em, agentId);
        existing.add(agentId);
      } catch (error) {
        if (
          error instanceof ProblemDetailsException &&
          error.getStatus() === 404
        ) {
          continue;
        }
        throw error;
      }
    }
    return existing;
  }

  private async resolveExistingTeamIds(
    teamIds: string[],
    manager?: EntityManager,
  ): Promise<ReadonlySet<string>> {
    if (teamIds.length === 0) {
      return new Set<string>();
    }

    const existing = new Set<string>();
    const em = manager ?? this.dataSource.manager;
    for (const teamId of teamIds) {
      try {
        await this.teamsService.requireActiveTeam(em, teamId);
        existing.add(teamId);
      } catch (error) {
        if (
          error instanceof ProblemDetailsException &&
          error.getStatus() === 404
        ) {
          continue;
        }
        throw error;
      }
    }
    return existing;
  }

  private async resolveExistingToolIds(
    toolIds: string[],
  ): Promise<ReadonlySet<string>> {
    if (toolIds.length === 0) {
      return new Set<string>();
    }

    const existing = new Set<string>();
    for (const toolId of toolIds) {
      try {
        await this.toolsService.findById(toolId);
        existing.add(toolId);
      } catch (error) {
        if (
          error instanceof ProblemDetailsException &&
          error.getStatus() === 404
        ) {
          continue;
        }
        throw error;
      }
    }
    return existing;
  }
}

export { GRAPH_SPEC_SCHEMA_VERSION };
