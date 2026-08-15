import type { GraphSpec } from '@aios/shared';
import {
  Column,
  CreateDateColumn,
  Entity,
  JoinColumn,
  ManyToOne,
  PrimaryColumn,
  Unique,
} from 'typeorm';
import { Workflow } from './workflow.entity';

@Entity({ schema: 'app', name: 'workflow_versions' })
@Unique('workflow_versions_workflow_version_number_unique', [
  'workflowId',
  'versionNumber',
])
@Unique('workflow_versions_id_workflow_unique', ['id', 'workflowId'])
export class WorkflowVersion {
  @PrimaryColumn({ type: 'uuid', name: 'id' })
  id!: string;

  @Column({ type: 'uuid', name: 'workflow_id' })
  workflowId!: string;

  @Column({ type: 'int', name: 'version_number' })
  versionNumber!: number;

  @Column({ type: 'jsonb', name: 'graph_spec' })
  graphSpec!: GraphSpec;

  @Column({ type: 'varchar', name: 'schema_version' })
  schemaVersion!: string;

  @CreateDateColumn({ type: 'timestamptz', name: 'created_at' })
  createdAt!: Date;

  @Column({ type: 'varchar', name: 'created_by', nullable: true })
  createdBy!: string | null;

  @ManyToOne(() => Workflow, (workflow) => workflow.versions, {
    onDelete: 'RESTRICT',
  })
  @JoinColumn({ name: 'workflow_id', referencedColumnName: 'id' })
  workflow?: Workflow;
}
