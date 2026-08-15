import {
  Column,
  Entity,
  JoinColumn,
  ManyToOne,
  PrimaryColumn,
  Unique,
} from 'typeorm';
import { APP_SCHEMA } from '../constants/teams.constants';
import { Team } from './team.entity';

@Entity({ schema: APP_SCHEMA, name: 'team_members' })
@Unique('team_members_team_agent_unique', ['teamId', 'agentId'])
export class TeamMember {
  @PrimaryColumn({ type: 'uuid', name: 'id' })
  id!: string;

  @Column({ type: 'uuid', name: 'team_id' })
  teamId!: string;

  @Column({ type: 'uuid', name: 'agent_id' })
  agentId!: string;

  @Column({ type: 'uuid', name: 'agent_version_id', nullable: true })
  agentVersionId!: string | null;

  @Column({ type: 'varchar', name: 'role_in_team' })
  roleInTeam!: string;

  @Column({ type: 'int', name: 'position' })
  position!: number;

  @ManyToOne(() => Team, (team) => team.members, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'team_id', referencedColumnName: 'id' })
  team?: Team;
}
