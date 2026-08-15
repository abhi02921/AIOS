import type { ApprovalRequest } from './entities/approval-request.entity.js';
import type { ApprovalSummary } from '@aios/shared';

export function toApprovalSummary(row: ApprovalRequest): ApprovalSummary {
  const title = readString(row.payload.title, 'Approval required');
  return {
    id: row.id,
    runId: row.run_id,
    runStepId: row.run_step_id,
    status: row.status as ApprovalSummary['status'],
    title,
    payload: row.payload,
    editableSchema: isRecord(row.payload.editableSchema)
      ? row.payload.editableSchema
      : undefined,
    editedPayload: row.edited_payload ?? undefined,
    decisionComment: row.decision_comment,
    decidedBy: row.decided_by,
    requestedAt: row.requested_at.toISOString(),
    decidedAt: row.decided_at?.toISOString() ?? null,
  };
}

export function toApprovalDetail(row: ApprovalRequest) {
  const payload = row.payload;
  return {
    approvalId: row.id,
    runId: row.run_id,
    stepId: row.run_step_id,
    nodeId: readString(payload.nodeId),
    title: readString(payload.title, 'Approval required'),
    instructions: readString(payload.instructions),
    presentPayload: payload.presentPayload ?? row.payload,
    editableSchema: isRecord(payload.editableSchema)
      ? payload.editableSchema
      : null,
    editableFields: isStringArray(payload.editableFields)
      ? payload.editableFields
      : null,
    status: row.status,
    createdAt: row.created_at.toISOString(),
  };
}

function readString(value: unknown, fallback = ''): string {
  return typeof value === 'string' ? value : fallback;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isStringArray(value: unknown): value is string[] {
  return (
    Array.isArray(value) && value.every((item) => typeof item === 'string')
  );
}
