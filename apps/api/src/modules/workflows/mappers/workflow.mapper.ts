import type {
  GraphSpec,
  ISODateTime,
  JsonSchema,
  UUID,
  WorkflowSummary,
} from '@aios/shared';
import { Workflow } from '../entities/workflow.entity';
import { WorkflowVersion } from '../entities/workflow-version.entity';

export interface WorkflowVersionSummaryResponse {
  id: UUID;
  workflowId: UUID;
  versionNumber: number;
  schemaVersion: string;
  createdAt: ISODateTime;
  createdBy: string | null;
}

export interface WorkflowVersionDetailResponse extends WorkflowVersionSummaryResponse {
  graphSpec: GraphSpec;
}

export interface WorkflowDetailResponse extends WorkflowSummary {
  currentVersion: WorkflowVersionSummaryResponse | null;
}

export interface WorkflowExportBundle {
  meta: {
    name: string;
    description?: string | null;
  };
  graphSpec: GraphSpec;
  schemaVersion: string;
  exportedAt: ISODateTime;
}

export interface TriggerSchemaResponse {
  workflowId: UUID;
  name: string;
  description?: string | null;
  schemaVersion: string;
  inputSchema: JsonSchema;
}

export function toWorkflowSummary(workflow: Workflow): WorkflowSummary {
  return {
    id: workflow.id,
    name: workflow.name,
    description: workflow.description,
    currentVersionId: workflow.currentVersionId as UUID,
    versionCount: workflow.versionCount,
    runCount: workflow.runCount,
    createdAt: workflow.createdAt.toISOString(),
    updatedAt: workflow.updatedAt.toISOString(),
  };
}

export function toWorkflowVersionSummary(
  version: WorkflowVersion,
): WorkflowVersionSummaryResponse {
  return {
    id: version.id,
    workflowId: version.workflowId,
    versionNumber: version.versionNumber,
    schemaVersion: version.schemaVersion,
    createdAt: version.createdAt.toISOString(),
    createdBy: version.createdBy,
  };
}

export function toWorkflowVersionDetail(
  version: WorkflowVersion,
): WorkflowVersionDetailResponse {
  return {
    ...toWorkflowVersionSummary(version),
    graphSpec: version.graphSpec,
  };
}

export function toWorkflowDetail(
  workflow: Workflow,
  currentVersion: WorkflowVersion | null,
): WorkflowDetailResponse {
  return {
    ...toWorkflowSummary(workflow),
    currentVersion: currentVersion
      ? toWorkflowVersionSummary(currentVersion)
      : null,
  };
}

export function toWorkflowExportBundle(
  workflow: Workflow,
  version: WorkflowVersion,
): WorkflowExportBundle {
  return {
    meta: {
      name: workflow.name,
      description: workflow.description,
    },
    graphSpec: version.graphSpec,
    schemaVersion: version.schemaVersion,
    exportedAt: new Date().toISOString(),
  };
}
