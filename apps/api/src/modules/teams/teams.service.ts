import type { TeamSnapshot, TeamSummary } from '@aios/shared';
import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, EntityManager, IsNull, Repository } from 'typeorm';
import { AgentVersionsService } from '../agents/agent-versions.service';
import { AgentsService } from '../agents/agents.service';
import {
  conflictProblem,
  notFoundProblem,
  validationProblem,
} from '../workspaces/exceptions/problem.exception';
import {
  buildPaginatedResponse,
  decodeCursor,
} from '../workspaces/utils/pagination.util';
import { generateUuidV7 } from '../workspaces/utils/uuid.util';
import { WorkspacesService } from '../workspaces/workspaces.service';
import {
  CreateTeamDto,
  ListTeamsQueryDto,
  SetTeamMembersDto,
  SupervisorConfigDto,
  SupervisorConfigPayload,
  TeamMemberInputDto,
  UpdateTeamDto,
} from './dto/team.dto';
import { TeamMember } from './entities/team-member.entity';
import { Team } from './entities/team.entity';

export interface TeamMemberResponse {
  id: string;
  agentId: string;
  agentVersionId: string | null;
  role: string;
  order: number;
}

export interface TeamDetailResponse extends TeamSummary {
  supervisorConfig: SupervisorConfigPayload;
  members: TeamMemberResponse[];
}

@Injectable()
export class TeamsService {
  constructor(
    @InjectRepository(Team)
    private readonly teamRepository: Repository<Team>,
    @InjectRepository(TeamMember)
    private readonly teamMemberRepository: Repository<TeamMember>,
    private readonly agentsService: AgentsService,
    private readonly agentVersionsService: AgentVersionsService,
    private readonly workspacesService: WorkspacesService,
    private readonly dataSource: DataSource,
  ) {}

  async list(query: ListTeamsQueryDto) {
    const workspaceId =
      await this.workspacesService.resolveDefaultWorkspaceId();
    const limit = query.limit ?? 20;
    const qb = this.teamRepository
      .createQueryBuilder('team')
      .where('team.workspace_id = :workspaceId', { workspaceId })
      .andWhere('team.deleted_at IS NULL')
      .orderBy('team.created_at', 'DESC')
      .addOrderBy('team.id', 'DESC')
      .take(limit + 1);

    if (query.cursor) {
      try {
        const cursor = decodeCursor(query.cursor);
        qb.andWhere(
          '(team.created_at < :createdAt OR (team.created_at = :createdAt AND team.id < :id))',
          {
            createdAt: cursor.createdAt,
            id: cursor.id,
          },
        );
      } catch {
        throw validationProblem('Invalid pagination cursor');
      }
    }

    const teams = await qb.getMany();
    const memberCounts = await this.loadMemberCounts(
      teams.map((team) => team.id),
    );
    const page = buildPaginatedResponse(teams, limit, (team) => ({
      id: team.id,
      createdAt: team.createdAt.toISOString(),
    }));

    return {
      items: page.items.map((team) =>
        this.toTeamSummary(team, memberCounts.get(team.id) ?? 0),
      ),
      nextCursor: page.nextCursor,
    };
  }

  async create(dto: CreateTeamDto): Promise<TeamDetailResponse> {
    const workspaceId =
      await this.workspacesService.resolveDefaultWorkspaceId();
    return this.dataSource.transaction((manager) =>
      this.createInTransaction(manager, workspaceId, dto),
    );
  }

  async findOne(teamId: string): Promise<TeamDetailResponse> {
    const team = await this.requireActiveTeam(this.dataSource.manager, teamId);
    const members = await this.loadOrderedMembers(teamId);
    return this.toTeamDetail(team, members);
  }

  async update(
    teamId: string,
    dto: UpdateTeamDto,
  ): Promise<TeamDetailResponse> {
    const team = await this.requireActiveTeam(this.dataSource.manager, teamId);

    if (dto.name && dto.name !== team.name) {
      await this.assertUniqueActiveName(
        this.dataSource.manager,
        team.workspaceId,
        dto.name,
        teamId,
      );
      team.name = dto.name;
    }

    if (dto.description !== undefined) {
      team.description = dto.description;
    }

    if (dto.supervisorConfig !== undefined) {
      team.supervisorConfig = await this.normalizeSupervisorConfig(
        this.dataSource.manager,
        dto.supervisorConfig,
      );
    }

    const saved = await this.teamRepository.save(team);
    const members = await this.loadOrderedMembers(saved.id);
    return this.toTeamDetail(saved, members);
  }

  async softDelete(teamId: string): Promise<void> {
    const team = await this.requireActiveTeam(this.dataSource.manager, teamId);
    team.deletedAt = new Date();
    await this.teamRepository.save(team);
  }

  async setMembers(
    teamId: string,
    dto: SetTeamMembersDto,
  ): Promise<TeamDetailResponse> {
    return this.dataSource.transaction((manager) =>
      this.setMembersInTransaction(manager, teamId, dto),
    );
  }

  async buildTeamSnapshot(teamId: string): Promise<TeamSnapshot> {
    const team = await this.requireActiveTeam(this.dataSource.manager, teamId);
    const members = await this.loadOrderedMembers(teamId);

    const resolvedMembers = await Promise.all(
      members.map(async (member) => ({
        agentId: member.agentId,
        agentVersionId: await this.resolveEffectiveAgentVersionId(
          this.dataSource.manager,
          member.agentId,
          member.agentVersionId,
        ),
        roleInTeam: member.roleInTeam,
        position: member.position,
      })),
    );

    const supervisorConfig = await this.resolveSupervisorSnapshot(
      this.dataSource.manager,
      team.supervisorConfig,
    );

    return {
      teamId: team.id,
      name: team.name,
      supervisorConfig,
      members: resolvedMembers,
    };
  }

  async requireActiveTeam(
    manager: EntityManager,
    teamId: string,
  ): Promise<Team> {
    const team = await manager.findOne(Team, {
      where: { id: teamId, deletedAt: IsNull() },
    });
    if (!team) {
      throw notFoundProblem(`Team ${teamId} was not found`);
    }
    return team;
  }

  async createInTransaction(
    manager: EntityManager,
    workspaceId: string,
    dto: CreateTeamDto,
  ): Promise<TeamDetailResponse> {
    await this.assertUniqueActiveName(manager, workspaceId, dto.name);

    const supervisorConfig = dto.supervisorConfig
      ? await this.normalizeSupervisorConfig(manager, dto.supervisorConfig)
      : {};

    const team = manager.create(Team, {
      id: generateUuidV7(),
      workspaceId,
      name: dto.name,
      description: dto.description ?? null,
      supervisorConfig,
    });

    const saved = await manager.save(Team, team);
    return this.toTeamDetail(saved, []);
  }

  async setMembersInTransaction(
    manager: EntityManager,
    teamId: string,
    dto: SetTeamMembersDto,
  ): Promise<TeamDetailResponse> {
    const team = await this.requireActiveTeam(manager, teamId);
    this.assertUniqueMemberAgents(dto.members);
    this.assertUniqueMemberOrders(dto.members);

    await manager.delete(TeamMember, { teamId });

    const members: TeamMember[] = [];
    for (const input of dto.members) {
      const agentVersionId = await this.resolvePinnedAgentVersion(
        manager,
        input.agentRef.agentId,
        input.agentRef.agentVersionId ?? null,
      );

      members.push(
        manager.create(TeamMember, {
          id: generateUuidV7(),
          teamId,
          agentId: input.agentRef.agentId,
          agentVersionId,
          roleInTeam: input.role,
          position: input.order,
        }),
      );
    }

    const savedMembers =
      members.length > 0 ? await manager.save(TeamMember, members) : [];

    return this.toTeamDetail(team, savedMembers);
  }

  private async normalizeSupervisorConfig(
    manager: EntityManager,
    config: SupervisorConfigDto,
  ): Promise<SupervisorConfigPayload> {
    const payload: SupervisorConfigPayload = { ...config };

    if (config.agentId) {
      await this.agentsService.requireActiveAgent(manager, config.agentId);
      if (config.agentVersionId) {
        await this.agentVersionsService.getVersionById(
          config.agentId,
          config.agentVersionId,
        );
      }
    } else if (config.agentVersionId) {
      throw validationProblem(
        'supervisorConfig.agentVersionId requires supervisorConfig.agentId',
      );
    }

    return payload;
  }

  private async resolveSupervisorSnapshot(
    manager: EntityManager,
    config: SupervisorConfigPayload,
  ): Promise<SupervisorConfigPayload> {
    if (!config.agentId) {
      return { ...config };
    }

    const supervisorAgentVersionId = await this.resolveEffectiveAgentVersionId(
      manager,
      config.agentId,
      config.agentVersionId ?? null,
    );

    return {
      ...config,
      supervisorAgentVersionId,
      agentVersionId: supervisorAgentVersionId,
    };
  }

  private async resolvePinnedAgentVersion(
    manager: EntityManager,
    agentId: string,
    agentVersionId: string | null,
  ): Promise<string | null> {
    await this.agentsService.requireActiveAgent(manager, agentId);
    if (!agentVersionId) {
      return null;
    }

    await this.agentVersionsService.getVersionById(agentId, agentVersionId);
    return agentVersionId;
  }

  private async resolveEffectiveAgentVersionId(
    manager: EntityManager,
    agentId: string,
    pinnedVersionId: string | null,
  ): Promise<string> {
    const agent = await this.agentsService.requireActiveAgent(manager, agentId);

    if (pinnedVersionId) {
      await this.agentVersionsService.getVersionById(agentId, pinnedVersionId);
      return pinnedVersionId;
    }

    if (!agent.currentVersionId) {
      throw validationProblem(
        `Agent ${agentId} has no current version to resolve for team snapshot`,
      );
    }

    return agent.currentVersionId;
  }

  private assertUniqueMemberAgents(members: TeamMemberInputDto[]): void {
    const seen = new Set<string>();
    for (const member of members) {
      if (seen.has(member.agentRef.agentId)) {
        throw validationProblem(
          `Agent ${member.agentRef.agentId} appears more than once in the team roster`,
        );
      }
      seen.add(member.agentRef.agentId);
    }
  }

  private assertUniqueMemberOrders(members: TeamMemberInputDto[]): void {
    const seen = new Set<number>();
    for (const member of members) {
      if (seen.has(member.order)) {
        throw validationProblem(
          `Duplicate member order ${member.order} in team roster`,
        );
      }
      seen.add(member.order);
    }
  }

  private async assertUniqueActiveName(
    manager: EntityManager,
    workspaceId: string,
    name: string,
    excludeTeamId?: string,
  ): Promise<void> {
    const qb = manager
      .createQueryBuilder(Team, 'team')
      .where('team.workspace_id = :workspaceId', { workspaceId })
      .andWhere('team.name = :name', { name })
      .andWhere('team.deleted_at IS NULL');

    if (excludeTeamId) {
      qb.andWhere('team.id != :excludeTeamId', { excludeTeamId });
    }

    const existing = await qb.getOne();
    if (existing) {
      throw conflictProblem(
        `An active team named "${name}" already exists in this workspace`,
      );
    }
  }

  private async loadOrderedMembers(teamId: string): Promise<TeamMember[]> {
    return this.teamMemberRepository.find({
      where: { teamId },
      order: { position: 'ASC', id: 'ASC' },
    });
  }

  private async loadMemberCounts(
    teamIds: string[],
  ): Promise<Map<string, number>> {
    if (teamIds.length === 0) {
      return new Map();
    }

    const rows = await this.teamMemberRepository
      .createQueryBuilder('member')
      .select('member.team_id', 'teamId')
      .addSelect('COUNT(*)', 'count')
      .where('member.team_id IN (:...teamIds)', { teamIds })
      .groupBy('member.team_id')
      .getRawMany<{ teamId: string; count: string }>();

    return new Map(rows.map((row) => [row.teamId, Number(row.count)]));
  }

  private toTeamSummary(team: Team, memberCount = 0): TeamSummary {
    return {
      id: team.id,
      name: team.name,
      description: team.description,
      memberCount,
      createdAt: team.createdAt.toISOString(),
      updatedAt: team.updatedAt.toISOString(),
    };
  }

  private toTeamDetail(team: Team, members: TeamMember[]): TeamDetailResponse {
    return {
      ...this.toTeamSummary(team, members.length),
      supervisorConfig: team.supervisorConfig,
      members: members.map((member) => ({
        id: member.id,
        agentId: member.agentId,
        agentVersionId: member.agentVersionId,
        role: member.roleInTeam,
        order: member.position,
      })),
    };
  }
}
