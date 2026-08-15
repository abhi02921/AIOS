export const NodeType = {
  TRIGGER: "trigger",
  AGENT: "agent",
  TEAM: "team",
  DECISION: "decision",
  LOOP: "loop",
  PARALLEL: "parallel",
  HUMAN_APPROVAL: "human_approval",
  TOOL: "tool",
} as const;
export type NodeType = (typeof NodeType)[keyof typeof NodeType];

export const RunStatus = {
  QUEUED: "queued",
  RUNNING: "running",
  AWAITING_APPROVAL: "awaiting_approval",
  COMPLETED: "completed",
  FAILED: "failed",
  CANCELED: "canceled",
  HALTED_BUDGET: "halted_budget",
} as const;
export type RunStatus = (typeof RunStatus)[keyof typeof RunStatus];

export const StepStatus = {
  PENDING: "pending",
  RUNNING: "running",
  SUCCEEDED: "succeeded",
  FAILED: "failed",
  SKIPPED: "skipped",
  AWAITING_APPROVAL: "awaiting_approval",
  CANCELED: "canceled",
} as const;
export type StepStatus = (typeof StepStatus)[keyof typeof StepStatus];

export const ApprovalStatus = {
  PENDING: "pending",
  APPROVED: "approved",
  REJECTED: "rejected",
  EDITED: "edited",
} as const;
export type ApprovalStatus =
  (typeof ApprovalStatus)[keyof typeof ApprovalStatus];

export const ApprovalAction = {
  APPROVE: "approve",
  REJECT: "reject",
  EDIT: "edit",
} as const;
export type ApprovalAction =
  (typeof ApprovalAction)[keyof typeof ApprovalAction];

export const ModelProvider = {
  OPENAI: "openai",
  ANTHROPIC: "anthropic",
  OLLAMA: "ollama",
  FAKE: "fake",
} as const;
export type ModelProvider = (typeof ModelProvider)[keyof typeof ModelProvider];

export const TriggerType = {
  MANUAL: "manual",
  API: "api",
} as const;
export type TriggerType = (typeof TriggerType)[keyof typeof TriggerType];

export const MemoryType = {
  NONE: "none",
  SESSION: "session",
} as const;
export type MemoryType = (typeof MemoryType)[keyof typeof MemoryType];

export const ToolKind = {
  BUILTIN: "builtin",
  HTTP: "http",
  MCP: "mcp",
} as const;
export type ToolKind = (typeof ToolKind)[keyof typeof ToolKind];

export const ConnectorKind = {
  MCP: "mcp",
} as const;
export type ConnectorKind = (typeof ConnectorKind)[keyof typeof ConnectorKind];

export const ConnectorAuthType = {
  OAUTH2: "oauth2",
  BEARER: "bearer",
  NONE: "none",
} as const;
export type ConnectorAuthType =
  (typeof ConnectorAuthType)[keyof typeof ConnectorAuthType];

export const ConnectorConnectionStatus = {
  PENDING: "pending",
  CONNECTED: "connected",
  ERROR: "error",
} as const;
export type ConnectorConnectionStatus =
  (typeof ConnectorConnectionStatus)[keyof typeof ConnectorConnectionStatus];

export const JobType = {
  START: "start",
  RESUME: "resume",
  CANCEL: "cancel",
} as const;
export type JobType = (typeof JobType)[keyof typeof JobType];

export const RunEventType = {
  RUN_STATUS_CHANGED: "run.status_changed",
  STEP_STARTED: "step.started",
  STEP_PROGRESS: "step.progress",
  STEP_FINISHED: "step.finished",
  APPROVAL_REQUESTED: "approval.requested",
  RUN_FINISHED: "run.finished",
} as const;
export type RunEventType = (typeof RunEventType)[keyof typeof RunEventType];
