import {
  Column,
  CreateDateColumn,
  DeleteDateColumn,
  Entity,
  JoinColumn,
  ManyToOne,
  OneToMany,
  PrimaryColumn,
  UpdateDateColumn,
} from 'typeorm';
import { AgentVersion } from './agent-version.entity';

@Entity({ schema: 'app', name: 'agents' })
export class Agent {
  @PrimaryColumn({ type: 'uuid', name: 'id' })
  id!: string;

  @Column({ type: 'uuid', name: 'workspace_id' })
  workspaceId!: string;

  @Column({ type: 'varchar', name: 'name' })
  name!: string;

  @Column({ type: 'text', name: 'description', nullable: true })
  description!: string | null;

  @Column({ type: 'uuid', name: 'current_version_id', nullable: true })
  currentVersionId!: string | null;

  @Column({ type: 'int', name: 'version_count', default: 0 })
  versionCount!: number;

  @CreateDateColumn({ type: 'timestamptz', name: 'created_at' })
  createdAt!: Date;

  @UpdateDateColumn({ type: 'timestamptz', name: 'updated_at' })
  updatedAt!: Date;

  @DeleteDateColumn({ type: 'timestamptz', name: 'deleted_at', nullable: true })
  deletedAt!: Date | null;

  @ManyToOne(() => AgentVersion, { nullable: true })
  @JoinColumn({ name: 'current_version_id', referencedColumnName: 'id' })
  currentVersion?: AgentVersion | null;

  @OneToMany(() => AgentVersion, (version) => version.agent)
  versions?: AgentVersion[];
}
