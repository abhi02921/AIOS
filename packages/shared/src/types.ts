import type {
  ApprovalAction,
  ApprovalStatus,
  JobType,
  MemoryType,
  ModelProvider,
  NodeType,
  RunEventType,
  RunStatus,
  StepStatus,
  ToolKind,
  TriggerType,
} from "./enums.js";

export type UUID = string;
export type ISODateTime = string;
export type JsonPrimitive = boolean | number | string | null;
export type JsonValue =
  JsonPrimitive | JsonValue[] | { [key: string]: JsonValue };
export type JsonObject = { [key: string]: JsonValue };
export type JsonSchema = Record<string, unknown>;

export type ComparisonOperator =
  "eq" | "ne" | "gt" | "gte" | "lt" | "lte" | "contains" | "exists" | "in";

export type Condition =
  | {
      field: string;
      op: ComparisonOperator;
      value?: JsonValue;
    }
  | { all: Condition[] }
  | { any: Condition[] };

export interface Guardrails {
  maxSteps?: number;
  maxTokens?: number;
  maxCostUsd?: number;
  maxSeconds?: number;
}

export interface GraphMeta {
  name: string;
  description?: string;
  guardrails?: Guardrails;
}

export interface NodePosition {
  x: number;
  y: number;
}

interface BaseNode<TType extends NodeType, TProperties> {
  id: string;
  type: TType;
  label?: string;
  position: NodePosition;
  properties: TProperties;
}

export interface InputMapping {
  [target: string]: string;
}

export type TriggerNode = BaseNode<
  "trigger",
  {
    triggerType: TriggerType;
    inputSchema: JsonSchema;
  }
>;

export type AgentNode = BaseNode<
  "agent",
  {
    agentRef: { agentId: UUID; version: "current" | number };
    promptOverride?: string;
    inputMapping?: InputMapping;
    outputKey?: string;
  }
>;

export type TeamNode = BaseNode<
  "team",
  {
    teamRef: { teamId: UUID };
    mode: "sequential" | "dynamic";
    supervisorConfig?: {
      prompt?: string;
      maxTurns?: number;
      retryMax?: number;
    };
    inputMapping?: InputMapping;
    outputKey?: string;
  }
>;

export type DecisionNode = BaseNode<
  "decision",
  {
    conditions: Array<{ id: string; label: string; when: Condition }>;
    defaultHandle: string;
  }
>;

export type LoopNode = BaseNode<
  "loop",
  {
    mode: "count" | "while";
    maxIterations: number;
    count?: number;
    whileCondition?: Condition;
  }
>;

export type ParallelNode = BaseNode<
  "parallel",
  {
    branches: Array<{ id: string; label: string }>;
    joinNodeId: string;
    failurePolicy: "fail_fast";
    joinPolicy: "all";
    outputKey?: string;
  }
>;

export type HumanApprovalNode = BaseNode<
  "human_approval",
  {
    title: string;
    instructions: string;
    presentMapping?: InputMapping;
    editableSchema?: JsonSchema;
    timeoutSeconds?: number | null;
  }
>;

export type ToolNode = BaseNode<
  "tool",
  {
    toolId: string;
    config: JsonObject;
    inputMapping?: InputMapping;
    outputKey?: string;
  }
>;

export type GraphNode =
  | TriggerNode
  | AgentNode
  | TeamNode
  | DecisionNode
  | LoopNode
  | ParallelNode
  | HumanApprovalNode
  | ToolNode;

export interface GraphEdge {
  id: string;
  source: string;
  target: string;
  sourceHandle?: string | null;
}

export interface GraphSpec {
  schemaVersion: "1.0";
  meta: GraphMeta;
  nodes: GraphNode[];
  edges: GraphEdge[];
}

export interface TokenUsage {
  prompt: number;
  completion: number;
  total: number;
}

export interface SessionMessage {
  role: "system" | "user" | "assistant" | "tool";
  content: string;
  name?: string;
  toolCallId?: string;
}

export interface RunMeta {
  runId: UUID;
  workflowVersionId: UUID;
  schemaVersion: "1.0";
  startedAt: ISODateTime;
  steps: number;
  tokens: TokenUsage;
  costUsd: number;
  traceId: string;
  loopCounters: Record<string, number>;
  sessionMemory: Record<string, SessionMessage[]>;
}

export interface RunState {
  input: JsonObject;
  nodes: Record<string, JsonValue>;
  meta: RunMeta;
}

export interface AgentVersionSnapshot {
  agentId: UUID;
  agentVersionId: UUID;
  role: string | null;
  goal: string | null;
  systemPrompt: string;
  modelProvider: ModelProvider;
  modelId: string;
  temperature: number | null;
  maxTokens?: number | null;
  supportsTemperature?: boolean;
  supportsMaxTokens?: boolean;
  memoryType: MemoryType;
  retryMax: number;
  retryBackoffMs: number;
  timeoutSeconds?: number | null;
  guardrails: Guardrails;
  tools: ToolSnapshot[];
}

export interface ToolSnapshot {
  toolId: UUID;
  key: string;
  kind: ToolKind;
  config: JsonObject;
  configSchema?: JsonSchema;
  mcpUrl?: string;
  connectorId?: UUID;
}

export interface TeamSnapshot {
  teamId: UUID;
  name: string;
  supervisorConfig: JsonObject;
  members: Array<{
    agentId: UUID;
    agentVersionId: UUID;
    roleInTeam: string;
    position: number;
  }>;
}

export interface ResolvedSpec {
  graphSpec: GraphSpec;
  agentPins: Record<UUID, AgentVersionSnapshot>;
  teamSnapshots: Record<UUID, TeamSnapshot>;
  toolSnapshots: Record<UUID, ToolSnapshot>;
}

export interface ApprovalDecision {
  approvalId: UUID;
  action: ApprovalAction;
  editedPayload?: JsonValue;
  comment?: string;
  idempotencyKey: string;
}

export interface RunJobEnvelope {
  schemaVersion: "1.0";
  jobId: UUID;
  type: JobType;
  runId: UUID;
  workflowVersionId?: UUID;
  resolvedSpec?: ResolvedSpec;
  inputs?: JsonObject;
  decision?: ApprovalDecision;
  traceId: string;
  enqueuedAt: ISODateTime;
}

export interface RunEventEnvelope<TData extends JsonObject = JsonObject> {
  schemaVersion: "1.0";
  eventId: UUID;
  runId: UUID;
  sequence: number;
  type: RunEventType;
  occurredAt: ISODateTime;
  traceId: string;
  workerId?: string;
  data: TData;
}

export interface ProblemFieldError {
  field?: string;
  nodeId?: string;
  message: string;
}

export interface ProblemDetails {
  type: string;
  title: string;
  status: number;
  detail: string;
  instance?: string;
  errors?: ProblemFieldError[];
}

export interface AgentSummary {
  id: UUID;
  name: string;
  description?: string | null;
  currentVersionId: UUID;
  versionCount: number;
  createdAt: ISODateTime;
  updatedAt: ISODateTime;
}

export interface WorkflowSummary {
  id: UUID;
  name: string;
  description?: string | null;
  currentVersionId: UUID;
  versionCount: number;
  runCount: number;
  createdAt: ISODateTime;
  updatedAt: ISODateTime;
}

export interface TeamSummary {
  id: UUID;
  name: string;
  description?: string | null;
  memberCount: number;
  createdAt: ISODateTime;
  updatedAt: ISODateTime;
}

export interface RunSummary {
  id: UUID;
  workflowId: UUID;
  workflowVersionId: UUID;
  status: RunStatus;
  triggerType: TriggerType;
  totalTokens: number;
  totalCostUsd: number;
  durationMs?: number | null;
  traceId: string;
  createdAt: ISODateTime;
  updatedAt: ISODateTime;
}

export interface RunStepSummary {
  id: UUID;
  runId: UUID;
  nodeId: string;
  nodeType: NodeType;
  name: string;
  status: StepStatus;
  attempt: number;
  input?: JsonValue;
  output?: JsonValue;
  tokens: number;
  costUsd: number;
  latencyMs?: number | null;
  spanId?: string | null;
  error?: JsonValue;
  startedAt?: ISODateTime | null;
  finishedAt?: ISODateTime | null;
}

export interface ApprovalSummary {
  id: UUID;
  runId: UUID;
  runStepId: UUID;
  status: ApprovalStatus;
  title: string;
  payload: JsonValue;
  editableSchema?: JsonSchema | null;
  editedPayload?: JsonValue;
  decisionComment?: string | null;
  decidedBy?: string | null;
  requestedAt: ISODateTime;
  decidedAt?: ISODateTime | null;
}

export interface PaginatedResponse<T> {
  items: T[];
  nextCursor: string | null;
}
