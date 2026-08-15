import { Test, TestingModule } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { DataSource, EntityManager, Repository } from 'typeorm';
import { AgentVersionsService } from '../agents/agent-versions.service';
import { AgentsService } from '../agents/agents.service';
import { WorkspacesService } from '../workspaces/workspaces.service';
import { TeamMember } from './entities/team-member.entity';
import { Team } from './entities/team.entity';
import { TeamsService } from './teams.service';

describe('TeamsService', () => {
  let service: TeamsService;
  let teamRepository: jest.Mocked<Repository<Team>>;
  let teamMemberRepository: jest.Mocked<Repository<TeamMember>>;
  let agentsService: jest.Mocked<AgentsService>;
  let agentVersionsService: jest.Mocked<AgentVersionsService>;
  let workspacesService: jest.Mocked<WorkspacesService>;
  let dataSource: { transaction: jest.Mock };

  const workspaceId = 'ws-1';
  const teamId = 'team-1';
  const agentId = 'agent-1';
  const versionId = 'version-1';

  beforeEach(async () => {
    dataSource = {
      transaction: jest.fn(
        async (callback: (manager: EntityManager) => Promise<unknown>) =>
          callback({
            findOne: jest.fn(),
            create: jest.fn((_entity, value) => value),
            save: jest.fn(async (_entity, value) => value),
            delete: jest.fn(),
            createQueryBuilder: jest.fn(),
          } as unknown as EntityManager),
      ),
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        TeamsService,
        {
          provide: getRepositoryToken(Team),
          useValue: {
            createQueryBuilder: jest.fn(),
            save: jest.fn(),
          },
        },
        {
          provide: getRepositoryToken(TeamMember),
          useValue: {
            find: jest.fn(),
            createQueryBuilder: jest.fn(),
          },
        },
        {
          provide: AgentsService,
          useValue: {
            requireActiveAgent: jest.fn(),
          },
        },
        {
          provide: AgentVersionsService,
          useValue: {
            getVersionById: jest.fn(),
          },
        },
        {
          provide: WorkspacesService,
          useValue: {
            resolveDefaultWorkspaceId: jest.fn().mockResolvedValue(workspaceId),
          },
        },
        {
          provide: DataSource,
          useValue: dataSource,
        },
      ],
    }).compile();

    service = module.get(TeamsService);
    teamRepository = module.get(getRepositoryToken(Team));
    teamMemberRepository = module.get(getRepositoryToken(TeamMember));
    agentsService = module.get(AgentsService);
    agentVersionsService = module.get(AgentVersionsService);
    workspacesService = module.get(WorkspacesService);
  });

  it('builds an ordered roster snapshot with concrete agent versions', async () => {
    const createdAt = new Date('2026-01-01T00:00:00.000Z');
    const updatedAt = new Date('2026-01-02T00:00:00.000Z');

    jest.spyOn(service, 'requireActiveTeam').mockResolvedValue({
      id: teamId,
      workspaceId,
      name: 'Research Team',
      description: null,
      supervisorConfig: {
        agentId,
        strategy: 'round_robin',
      },
      createdAt,
      updatedAt,
      deletedAt: null,
    });

    teamMemberRepository.find.mockResolvedValue([
      {
        id: 'member-1',
        teamId,
        agentId,
        agentVersionId: versionId,
        roleInTeam: 'researcher',
        position: 1,
      },
    ]);

    agentsService.requireActiveAgent.mockResolvedValue({
      id: agentId,
      currentVersionId: 'current-version',
    } as never);
    agentVersionsService.getVersionById.mockResolvedValue({
      id: versionId,
    } as never);

    const snapshot = await service.buildTeamSnapshot(teamId);

    expect(snapshot).toEqual({
      teamId,
      name: 'Research Team',
      supervisorConfig: expect.objectContaining({
        agentId,
        strategy: 'round_robin',
        supervisorAgentVersionId: 'current-version',
        agentVersionId: 'current-version',
      }),
      members: [
        {
          agentId,
          agentVersionId: versionId,
          roleInTeam: 'researcher',
          position: 1,
        },
      ],
    });
    expect(agentVersionsService.getVersionById).toHaveBeenCalledWith(
      agentId,
      versionId,
    );
    expect(agentsService.requireActiveAgent).toHaveBeenCalled();
  });

  it('rejects duplicate agents when setting members', async () => {
    jest.spyOn(service, 'requireActiveTeam').mockResolvedValue({
      id: teamId,
      workspaceId,
      name: 'Ops',
      description: null,
      supervisorConfig: {},
      createdAt: new Date(),
      updatedAt: new Date(),
      deletedAt: null,
    });

    await expect(
      service.setMembers(teamId, {
        members: [
          {
            agentRef: { agentId },
            role: 'writer',
            order: 0,
          },
          {
            agentRef: { agentId },
            role: 'reviewer',
            order: 1,
          },
        ],
      }),
    ).rejects.toMatchObject({ response: { status: 422 } });
  });

  it('uses workspaces service for list queries', async () => {
    const qb = {
      where: jest.fn().mockReturnThis(),
      andWhere: jest.fn().mockReturnThis(),
      orderBy: jest.fn().mockReturnThis(),
      addOrderBy: jest.fn().mockReturnThis(),
      take: jest.fn().mockReturnThis(),
      getMany: jest.fn().mockResolvedValue([]),
    };
    teamRepository.createQueryBuilder.mockReturnValue(qb as never);
    teamMemberRepository.createQueryBuilder.mockReturnValue({
      select: jest.fn().mockReturnThis(),
      addSelect: jest.fn().mockReturnThis(),
      where: jest.fn().mockReturnThis(),
      groupBy: jest.fn().mockReturnThis(),
      getRawMany: jest.fn().mockResolvedValue([]),
    } as never);

    await service.list({});

    expect(workspacesService.resolveDefaultWorkspaceId).toHaveBeenCalled();
    expect(qb.where).toHaveBeenCalledWith('team.workspace_id = :workspaceId', {
      workspaceId,
    });
  });
});
