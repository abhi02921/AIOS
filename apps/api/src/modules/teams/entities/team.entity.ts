import type { JsonObject } from '@aios/shared';
import {
  Column,
  CreateDateColumn,
  DeleteDateColumn,
  Entity,
  OneToMany,
  PrimaryColumn,
  UpdateDateColumn,
} from 'typeorm';
import { APP_SCHEMA } from '../constants/teams.constants';
import { TeamMember } from './team-member.entity';

@Entity({ schema: APP_SCHEMA, name: 'teams' })
export class Team {
  @PrimaryColumn({ type: 'uuid', name: 'id' })
  id!: string;

  @Column({ type: 'uuid', name: 'workspace_id' })
  workspaceId!: string;

  @Column({ type: 'varchar', name: 'name' })
  name!: string;

  @Column({ type: 'text', name: 'description', nullable: true })
  description!: string | null;

  @Column({
    type: 'jsonb',
    name: 'supervisor_config',
    default: () => "'{}'",
  })
  supervisorConfig!: JsonObject;

  @CreateDateColumn({ type: 'timestamptz', name: 'created_at' })
  createdAt!: Date;

  @UpdateDateColumn({ type: 'timestamptz', name: 'updated_at' })
  updatedAt!: Date;

  @DeleteDateColumn({ type: 'timestamptz', name: 'deleted_at', nullable: true })
  deletedAt!: Date | null;

  @OneToMany(() => TeamMember, (member) => member.team)
  members?: TeamMember[];
}
