import type {
  AgentSummary,
  ApprovalSummary,
  GraphSpec,
  JsonObject,
  PaginatedResponse,
  RunStepSummary,
  RunSummary,
  TeamSummary,
  WorkflowSummary,
} from "@aios/shared";
import { ApprovalAction } from "@aios/shared";
import { apiRequest } from "@/lib/api/client";
import { createIdempotencyKey } from "@/lib/utils/idempotency";

export interface Workspace {
  id: string;
  name: string;
  createdAt: string;
  updatedAt: string;
}

export interface AgentDetail extends AgentSummary {
  description?: string | null;
  currentVersion?: AgentVersion;
  versions?: AgentVersion[];
}

export interface AgentVersion {
  id: string;
  versionNumber: number;
  role?: string | null;
  goal?: string | null;
  instructions: string;
  systemPrompt: string;
  modelProvider: string;
  modelId: string;
  temperature: number | null;
  maxTokens?: number | null;
  memoryType: string;
  retryMax: number;
  retryBackoffMs: number;
  timeoutSeconds?: number | null;
  guardrails?: Record<string, unknown>;
  tools?: Array<{ toolId: string; config: JsonObject }>;
  createdAt: string;
}

export interface CreateAgentPayload {
  name: string;
  description?: string;
  instructions?: string;
  systemPrompt?: string;
  role?: string;
  goal?: string;
  modelProvider: string;
  modelId: string;
  temperature?: number | null;
  maxTokens?: number;
  memoryType?: string;
  retryMax?: number;
  retryBackoffMs?: number;
  timeoutSeconds?: number;
  guardrails?: Record<string, unknown>;
  tools?: Array<{ toolId: string; config?: JsonObject }>;
}

export interface AgentGenerateDraft {
  name: string;
  description?: string;
  instructions: string;
  modelProvider: string;
  modelId: string;
  temperature?: number | null;
  memoryType: string;
  tools: Array<{ toolId: string; config?: JsonObject }>;
}

export interface AgentGenerateResponse {
  message: string;
  draft: AgentGenerateDraft | null;
  canCreate: boolean;
}

export interface WorkflowGenerateDraft {
  name: string;
  description?: string;
  graphSpec: GraphSpec;
}

export interface WorkflowGenerateResponse {
  message: string;
  draft: WorkflowGenerateDraft | null;
  canCreate: boolean;
}

export interface WorkflowDetail extends WorkflowSummary {
  description?: string | null;
  currentVersion?: WorkflowVersionSummary | null;
}

export interface WorkflowVersionSummary {
  id: string;
  workflowId: string;
  versionNumber: number;
  schemaVersion: string;
  createdAt: string;
  createdBy?: string | null;
}

export interface WorkflowVersion extends WorkflowVersionSummary {
  graphSpec: GraphSpec;
}

export interface TeamDetail extends TeamSummary {
  description?: string | null;
  supervisorConfig?: Record<string, unknown>;
  members?: TeamMember[];
}

export interface TeamMember {
  id: string;
  agentId: string;
  agentVersionId?: string;
  role: string;
  order: number;
  agentName?: string;
}

export interface TemplateSummary {
  id: string;
  name: string;
  description?: string | null;
  category?: string;
  nodeCount?: number;
  createdAt: string;
}

export interface TemplateDetail extends TemplateSummary {
  bundle?: {
    workflow?: GraphSpec;
    agents?: Array<{ role: string; name: string }>;
  };
}

export interface ToolSummary {
  id: string;
  key: string;
  name: string;
  description?: string;
  kind: string;
  connectorId?: string | null;
  configSchema?: Record<string, unknown>;
}

export interface ConnectorSummary {
  id: string;
  key: string;
  name: string;
  description?: string | null;
  kind: string;
  authType: string;
  mcpUrl?: string | null;
  isSeed: boolean;
  createdAt: string;
}

export interface ConnectorConnectionSummary {
  id: string;
  connectorId: string;
  connectorKey?: string | null;
  connectorName?: string | null;
  status: string;
  displayName: string;
  mcpUrl?: string | null;
  lastError?: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface ProviderSummary {
  id: string;
  name: string;
  models: Array<{
    id: string;
    name?: string;
    label?: string;
    supportsTemperature?: boolean;
    supportsMaxTokens?: boolean;
  }>;
  configured: boolean;
}

export interface RunDetail extends RunSummary {
  workflowName?: string;
  inputs?: JsonObject;
  output?: unknown;
  logicalState?: JsonObject;
  error?: unknown;
}

export interface ApprovalDetail {
  approvalId: string;
  runId: string;
  stepId: string;
  nodeId: string;
  title: string;
  instructions: string;
  presentPayload: unknown;
  editableSchema: Record<string, unknown> | null;
  editableFields: string[] | null;
  status: string;
  createdAt: string;
}

export interface TriggerSchemaResponse {
  workflowId: string;
  name: string;
  description?: string | null;
  schemaVersion: string;
  inputSchema: Record<string, unknown>;
}

export interface ValidationResponse {
  valid: boolean;
  errors?: Array<{ nodeId?: string; field?: string; message: string }>;
}

export const api = {
  workspace: {
    current: () => apiRequest<Workspace>("/workspaces/current"),
  },

  agents: {
    list: (params?: { limit?: number; cursor?: string }) => {
      const qs = new URLSearchParams();
      if (params?.limit) qs.set("limit", String(params.limit));
      if (params?.cursor) qs.set("cursor", params.cursor);
      const q = qs.toString();
      return apiRequest<PaginatedResponse<AgentSummary>>(
        `/agents${q ? `?${q}` : ""}`,
      );
    },
    get: (id: string) => apiRequest<AgentDetail>(`/agents/${id}`),
    create: (payload: CreateAgentPayload) =>
      apiRequest<AgentDetail>("/agents", { method: "POST", body: payload }),
    generate: (payload: {
      messages: Array<{ role: "user" | "assistant"; content: string }>;
      modelProvider?: string;
      modelId?: string;
      draft?: Partial<AgentGenerateDraft>;
    }) =>
      apiRequest<AgentGenerateResponse>("/agents/generate", {
        method: "POST",
        body: payload,
      }),
    update: (id: string, payload: { name?: string; description?: string }) =>
      apiRequest<AgentDetail>(`/agents/${id}`, {
        method: "PATCH",
        body: payload,
      }),
    delete: (id: string) =>
      apiRequest<{ deleted: boolean }>(`/agents/${id}`, { method: "DELETE" }),
    clone: (id: string, name?: string) =>
      apiRequest<{ agentId: string; versionId: string }>(
        `/agents/${id}/clone`,
        {
          method: "POST",
          body: name ? { name } : {},
        },
      ),
    listVersions: (id: string) =>
      apiRequest<AgentVersion[]>(`/agents/${id}/versions`).then((rows) => ({
        items: rows,
      })),
    createVersion: (
      id: string,
      payload: Omit<CreateAgentPayload, "name" | "description">,
    ) =>
      apiRequest<AgentVersion>(`/agents/${id}/versions`, {
        method: "POST",
        body: payload,
      }),
    getVersion: (id: string, versionNumber: number) =>
      apiRequest<AgentVersion>(`/agents/${id}/versions/${versionNumber}`),
  },

  workflows: {
    list: (params?: { limit?: number; cursor?: string }) => {
      const qs = new URLSearchParams();
      if (params?.limit) qs.set("limit", String(params.limit));
      if (params?.cursor) qs.set("cursor", params.cursor);
      const q = qs.toString();
      return apiRequest<PaginatedResponse<WorkflowSummary>>(
        `/workflows${q ? `?${q}` : ""}`,
      );
    },
    get: (id: string) => apiRequest<WorkflowDetail>(`/workflows/${id}`),
    create: (payload: {
      name: string;
      description?: string;
      graphSpec?: GraphSpec;
    }) =>
      apiRequest<WorkflowDetail>("/workflows", {
        method: "POST",
        body: payload,
      }),
    update: (id: string, payload: { name?: string; description?: string }) =>
      apiRequest<WorkflowDetail>(`/workflows/${id}`, {
        method: "PATCH",
        body: payload,
      }),
    delete: (id: string) =>
      apiRequest<{ deleted: boolean }>(`/workflows/${id}`, {
        method: "DELETE",
      }),
    listVersions: (id: string) =>
      apiRequest<WorkflowVersionSummary[]>(`/workflows/${id}/versions`).then(
        (rows) => ({ items: rows }),
      ),
    createVersion: (
      id: string,
      graphSpec: GraphSpec,
      baseVersionNumber: number,
    ) =>
      apiRequest<WorkflowVersion>(`/workflows/${id}/versions`, {
        method: "POST",
        body: { graphSpec, baseVersionNumber },
      }),
    getVersion: (id: string, versionNumber: number) =>
      apiRequest<WorkflowVersion>(`/workflows/${id}/versions/${versionNumber}`),
    validate: (id: string, graphSpec: GraphSpec) =>
      apiRequest<ValidationResponse>(`/workflows/${id}/validate`, {
        method: "POST",
        body: { graphSpec },
      }),
    export: (id: string) =>
      apiRequest<{ graphSpec: GraphSpec; meta: Record<string, unknown> }>(
        `/workflows/${id}/export`,
      ),
    generate: (
      messages: Array<{ role: "user" | "assistant"; content: string }>,
      currentGraphSpec?: GraphSpec,
    ) =>
      apiRequest<WorkflowGenerateResponse>("/workflows/generate", {
        method: "POST",
        body: currentGraphSpec
          ? { messages, currentGraphSpec }
          : { messages },
      }),
    import: (payload: {
      meta: { name: string; description?: string };
      graphSpec: GraphSpec;
      schemaVersion: string;
    }) =>
      apiRequest<{ workflowId: string; versionId: string }>(
        "/workflows/import",
        {
          method: "POST",
          body: payload,
        },
      ),
    triggerSchema: (id: string) =>
      apiRequest<TriggerSchemaResponse>(
        `/public/workflows/${id}/trigger-schema`,
      ),
  },

  teams: {
    list: (params?: { limit?: number; cursor?: string }) => {
      const qs = new URLSearchParams();
      if (params?.limit) qs.set("limit", String(params.limit));
      if (params?.cursor) qs.set("cursor", params.cursor);
      const q = qs.toString();
      return apiRequest<PaginatedResponse<TeamSummary>>(
        `/teams${q ? `?${q}` : ""}`,
      );
    },
    get: (id: string) => apiRequest<TeamDetail>(`/teams/${id}`),
    create: (payload: {
      name: string;
      description?: string;
      supervisorConfig?: Record<string, unknown>;
    }) => apiRequest<TeamDetail>("/teams", { method: "POST", body: payload }),
    update: (
      id: string,
      payload: {
        name?: string;
        description?: string;
        supervisorConfig?: Record<string, unknown>;
      },
    ) =>
      apiRequest<TeamDetail>(`/teams/${id}`, {
        method: "PATCH",
        body: payload,
      }),
    delete: (id: string) =>
      apiRequest<{ deleted: boolean }>(`/teams/${id}`, { method: "DELETE" }),
    setMembers: (
      id: string,
      members: Array<{
        agentRef: { agentId: string; agentVersionId?: string };
        role: string;
        order: number;
      }>,
    ) =>
      apiRequest<TeamDetail>(`/teams/${id}/members`, {
        method: "PUT",
        body: { members },
      }),
  },

  templates: {
    list: (params?: { limit?: number; cursor?: string }) => {
      const qs = new URLSearchParams();
      if (params?.limit) qs.set("limit", String(params.limit));
      if (params?.cursor) qs.set("cursor", params.cursor);
      const q = qs.toString();
      return apiRequest<PaginatedResponse<TemplateSummary>>(
        `/templates${q ? `?${q}` : ""}`,
      );
    },
    get: (id: string) => apiRequest<TemplateDetail>(`/templates/${id}`),
    instantiate: (id: string, workflowName?: string) =>
      apiRequest<{ workflowId: string }>(`/templates/${id}/instantiate`, {
        method: "POST",
        body: workflowName ? { workflowName } : {},
      }),
  },

  runs: {
    list: (params?: {
      workflowId?: string;
      status?: string;
      limit?: number;
      cursor?: string;
    }) => {
      const qs = new URLSearchParams();
      if (params?.workflowId) qs.set("workflowId", params.workflowId);
      if (params?.status) qs.set("status", params.status);
      if (params?.limit) qs.set("limit", String(params.limit));
      if (params?.cursor) qs.set("cursor", params.cursor);
      const q = qs.toString();
      return apiRequest<PaginatedResponse<RunSummary>>(
        `/runs${q ? `?${q}` : ""}`,
      );
    },
    get: (id: string) => apiRequest<RunDetail>(`/runs/${id}`),
    steps: (id: string, params?: { limit?: number; cursor?: string }) => {
      const qs = new URLSearchParams();
      if (params?.limit) qs.set("limit", String(params.limit));
      if (params?.cursor) qs.set("cursor", params.cursor);
      const q = qs.toString();
      return apiRequest<PaginatedResponse<RunStepSummary>>(
        `/runs/${id}/steps${q ? `?${q}` : ""}`,
      );
    },
    start: (
      payload: { workflowId: string; version?: number; inputs: JsonObject },
      idempotencyKey = createIdempotencyKey("run"),
    ) =>
      apiRequest<RunDetail>("/runs", {
        method: "POST",
        body: payload,
        idempotencyKey,
      }),
    cancel: (id: string) =>
      apiRequest<{ runId: string; status: "cancelRequested" }>(
        `/runs/${id}/cancel`,
        {
          method: "POST",
        },
      ),
    triggerPublic: (
      workflowId: string,
      inputs: JsonObject,
      idempotencyKey = createIdempotencyKey("trigger"),
    ) =>
      apiRequest<RunDetail>(`/public/workflows/${workflowId}/trigger`, {
        method: "POST",
        body: { inputs },
        idempotencyKey,
      }),
  },

  approvals: {
    list: (params?: { status?: string; limit?: number; cursor?: string }) => {
      const qs = new URLSearchParams();
      if (params?.status) qs.set("status", params.status);
      if (params?.limit) qs.set("limit", String(params.limit));
      if (params?.cursor) qs.set("cursor", params.cursor);
      const q = qs.toString();
      return apiRequest<PaginatedResponse<ApprovalSummary>>(
        `/approvals${q ? `?${q}` : ""}`,
      );
    },
    get: (id: string) => apiRequest<ApprovalDetail>(`/approvals/${id}`),
    decide: (
      id: string,
      action: ApprovalAction,
      options?: { comment?: string; editedPayload?: Record<string, unknown> },
      idempotencyKey = createIdempotencyKey("approval"),
    ) =>
      apiRequest<{
        approvalId: string;
        runId: string;
        status: string;
        idempotent: boolean;
      }>(`/approvals/${id}/decision`, {
        method: "POST",
        body: {
          action,
          comment: options?.comment,
          editedPayload: options?.editedPayload,
        },
        idempotencyKey,
      }),
  },

  tools: {
    list: () => apiRequest<{ items: ToolSummary[] }>("/tools"),
    get: (id: string) => apiRequest<ToolSummary>(`/tools/${id}`),
  },

  connectors: {
    list: () => apiRequest<{ items: ConnectorSummary[] }>("/connectors"),
    create: (payload: {
      key: string;
      name: string;
      description?: string;
      mcpUrl?: string;
      authType?: string;
    }) =>
      apiRequest<ConnectorSummary>("/connectors", {
        method: "POST",
        body: payload,
      }),
    connect: (
      id: string,
      payload?: { token?: string; displayName?: string; mcpUrl?: string },
    ) =>
      apiRequest<
        ConnectorConnectionSummary & { authorizeUrl?: string; connectionId?: string }
      >(`/connectors/${id}/connect`, {
        method: "POST",
        body: payload ?? {},
      }),
    listConnections: () =>
      apiRequest<{ items: ConnectorConnectionSummary[] }>(
        "/connectors/connections",
      ),
    disconnect: (id: string) =>
      apiRequest<{ deleted: boolean }>(`/connectors/connections/${id}`, {
        method: "DELETE",
      }),
    remove: (id: string) =>
      apiRequest<{ deleted: boolean }>(`/connectors/${id}`, {
        method: "DELETE",
      }),
  },

  providers: {
    list: () =>
      apiRequest<{ providers: ProviderSummary[] }>("/providers").then(
        (res) => ({
          items: res.providers ?? [],
        }),
      ),
  },
};

export { ApprovalAction };
