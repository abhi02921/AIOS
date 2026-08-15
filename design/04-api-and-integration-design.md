# AIOS — Design Doc 4: API & Integration Design

| Field     | Value                                                                                            |
| --------- | ------------------------------------------------------------------------------------------------ |
| Document  | 04 — API & Integration Design                                                                    |
| Project   | AI Agent Operating System (AIOS)                                                                 |
| Status    | **v1.1 (Approved)**                                                                              |
| Depth     | Formal / thorough (contracts + schemas + examples)                                               |
| Traces to | [01](01-requirements-and-scope.md), [02](02-system-architecture.md), [03](03-database-design.md) |
| Next doc  | 05 — UI/UX Design                                                                                |

> Defines every **canonical contract** that crosses a boundary: the **graph-spec** (UI↔API↔runtime), the **REST**
> API, the **WebSocket** event stream, the **control-plane↔runtime** Redis protocol, and the **model-router**
> interface. `[SEAM]` marks a deferred extension point. This document is the **single source of truth** for wire
> formats; Doc 03 owns persistence column names.

---

## 1. Purpose

Make the boundaries explicit and stable so three services (TS frontend, TS API, Python runtime) evolve
independently against versioned contracts. The **graph-spec** is the authoring contract; **RunState** is the
runtime execution contract. All JSON on the wire uses **camelCase**; the API maps to **snake_case** columns in
PostgreSQL (Doc 03).

## 2. API Conventions

### 2.1 Wire format & DB mapping

| Wire (camelCase)    | DB column (snake_case) | Notes                                                         |
| ------------------- | ---------------------- | ------------------------------------------------------------- |
| `runId`             | `run_id`               | UUID v7                                                       |
| `workflowId`        | `workflow_id`          |                                                               |
| `workflowVersionId` | `workflow_version_id`  |                                                               |
| `schemaVersion`     | `schema_version`       | graph-spec envelope                                           |
| `outputKey`         | —                      | graph-spec property only                                      |
| `idempotencyKey`    | `idempotency_key`      | header → column                                               |
| `nextCursor`        | —                      | response-only                                                 |
| `createdAt`         | `created_at`           | ISO-8601 UTC on wire                                          |
| `occurredAt`        | —                      | event envelope only                                           |
| `sequence`          | `sequence_no`          | monotonic per `runId`; assigned by runtime before XADD (§6.3) |
| `jobId`             | `id`                   | UUIDv7 `job_outbox` primary key (§6.1)                        |
| job envelope `type` | `job_type`             | `start` / `resume` / `cancel`                                 |
| `dedupKey`          | `dedup_key`            | outbox dedup within a run + job `type`                        |
| `payloadHash`       | `payload_hash`         | SHA-256 of canonical job payload JSON                         |

- **Base path / versioning:** `/api/v1`. Breaking changes → `/api/v2`. The graph-spec carries its own `schemaVersion` (`"1.0"` for MVP).
- **Content types:** `application/json`; errors as `application/problem+json`.
- **Time:** ISO-8601 UTC on all timestamps.

### 2.2 Error model (RFC 7807)

All API errors return Problem Details. Graph validation and save-time semantic checks include actionable node context:

```json
{
  "type": "https://aios.dev/problems/graph-validation",
  "title": "Graph validation failed",
  "status": 422,
  "detail": "Decision node n_qa_gate is missing handle 'fail'.",
  "instance": "/api/v1/workflows/wf_abc/validate",
  "errors": [
    {
      "nodeId": "n_qa_gate",
      "field": "properties.defaultHandle",
      "message": "Must reference an existing condition id or 'default'."
    },
    {
      "nodeId": "n_parallel",
      "field": "properties.joinNodeId",
      "message": "Must reference a reachable join node downstream of all branches."
    }
  ]
}
```

| Problem `type`       | HTTP | When                                                                      |
| -------------------- | ---- | ------------------------------------------------------------------------- |
| `…/validation`       | 422  | Request DTO / JSON Schema failure                                         |
| `…/graph-validation` | 422  | Semantic graph-spec errors (includes `nodeId`, `field`)                   |
| `…/not-found`        | 404  | Missing entity                                                            |
| `…/conflict`         | 409  | Optimistic version conflict; approval idempotency payload mismatch (§2.3) |
| `…/rate-limit`       | 429  | Consumer or run-start quota exceeded                                      |
| `…/internal`         | 500  | Unhandled server error (never swallowed — NFR-RE-2)                       |

### 2.3 Idempotency

- **Run starts:** `Idempotency-Key` header on `POST /runs` and `POST /public/…/trigger`. The API deduplicates via `runs.idempotency_key` (unique per workspace when auth is enabled; global in MVP). **First** request with a key → `202` with the new run body. **Duplicate** key (same key, any retry) → `200` with the **same run body** as the original success (not `409`, not a second `202`).
- **Approval decisions:** `Idempotency-Key` header on `POST /approvals/:id/decision`. Same key + same payload → idempotent success; same key + different payload → `409`.
- **Job dispatch:** every enqueued job carries a deterministic `jobId`, plus `dedupKey` and `payloadHash` persisted in `job_outbox` (see §6.1).

### 2.4 Pagination

List endpoints accept `?limit=` (default 20, max 100) and `?cursor=` (opaque, base64-encoded `{ id, createdAt }` of the last item). Responses:

```json
{ "items": [ … ], "nextCursor": "eyJpZCI6Li4uLCJjcmVhdGVkQXQiOi4uLiJ9" }
```

When `nextCursor` is absent, the client has reached the end. Sort order is stable: `createdAt DESC, id DESC`.

### 2.5 Validation

- Request DTOs validated with class-validator (API).
- Graph-spec validated with shared JSON Schema on save, validate, and run-start (compile-time TS types + runtime Pydantic — NFR-MA-2).

### 2.6 Auth [SEAM]

MVP = trusted local deployment, no auth enforced. Seam (Phase 2): `Authorization: Bearer <token>` or API keys scoped to `workspaceId`. All resource paths are workspace-scoped when auth is enabled. Public consumer endpoints (§4.7) use a separate API-key class with stricter rate limits.

### 2.7 Rate limiting [SEAM — contract defined, enforcement Phase 2]

| Scope                                      | Limit (default)      | Response            |
| ------------------------------------------ | -------------------- | ------------------- |
| `POST /runs` (authenticated)               | 60/min per workspace | 429 + `Retry-After` |
| `POST /public/workflows/:id/trigger`       | 30/min per API key   | 429 + `Retry-After` |
| `GET /public/workflows/:id/trigger-schema` | 120/min per API key  | 429                 |

MVP may no-op these limits; response shape and headers are fixed so clients can rely on them.

### 2.8 Trace correlation

Every inbound HTTP request, outbound model call, tool invocation, job, and event carries:

- `traceId` — W3C `traceparent` / OTel trace id (generated if absent).
- `spanId` — current span.
- `runId`, `stepId`, `nodeId` — propagated on run-scoped work.

The API injects `traceId` into enqueued jobs; the runtime attaches it to events and model-router spans. WebSocket events include `traceId` when present on the originating runtime event.

---

## 3. The Graph-Spec Contract (linchpin)

### 3.1 Envelope (authoring)

```json
{
  "schemaVersion": "1.0",
  "meta": { "name": "SDLC Pipeline", "description": "…" },
  "nodes": [
    {
      "id": "n_trigger",
      "type": "trigger",
      "position": { "x": 0, "y": 0 },
      "properties": {}
    }
  ],
  "edges": [
    {
      "id": "e1",
      "source": "n_trigger",
      "target": "n_pm",
      "sourceHandle": null
    }
  ]
}
```

- `nodes[].id` — stable string identifier, unique within the graph.
- `edges[].sourceHandle` — required for multi-handle nodes (`decision`, `loop`, `parallel`, `human_approval`); `null` for single-output nodes.
- Edge-level `condition` is **not used in v1** — routing is entirely node-driven (decision conditions live on the node; parallel branches are declared on the parallel node).

### 3.2 RunState (runtime execution contract)

During a run the runtime maintains a **RunState** object (LangGraph state channel). This is the canonical shape for templating, condition evaluation, and checkpoint persistence:

```typescript
interface RunState {
  input: Record<string, unknown>; // trigger inputs (immutable after start)
  nodes: Record<string, unknown>; // node outputs keyed by outputKey || nodeId
  meta: {
    runId: string;
    workflowVersionId: string;
    schemaVersion: string;
    startedAt: string; // ISO-8601
    steps: number;
    tokens: { prompt: number; completion: number; total: number };
    costUsd: number;
    traceId?: string;
    loopCounters: Record<string, number>; // loop nodeId → current iteration
    sessionMemory: Record<string, unknown>; // keyed by node output key (outputKey ?? nodeId)
  };
}
```

**Output key resolution:** each executable node declares optional `properties.outputKey`. On success the node writes its result to `nodes[outputKey ?? nodeId]`. Downstream nodes read upstream data from `nodes` automatically along edges; explicit templating is the escape hatch.

**Example after QA node completes:**

```json
{
  "input": { "featureRequest": "Add SSO" },
  "nodes": {
    "n_pm": { "spec": "…", "artifacts": [] },
    "pm": { "spec": "…", "artifacts": [] },
    "n_qa": { "passed": true, "findings": [] }
  },
  "meta": {
    "runId": "r_…",
    "workflowVersionId": "wv_…",
    "schemaVersion": "1.0",
    "startedAt": "…",
    "steps": 4,
    "tokens": { "prompt": 1200, "completion": 800, "total": 2000 },
    "costUsd": 0.04,
    "traceId": "…",
    "loopCounters": { "n_retry": 2 },
    "sessionMemory": { "pm": [{ "role": "assistant", "content": "…" }] }
  }
}
```

### 3.3 Templating

Templates are literal strings with `{{path}}` placeholders. Paths are **dot-separated** lookups into RunState (no arbitrary code, no eval):

| Template                   | Resolves to                       |
| -------------------------- | --------------------------------- |
| `{{input.featureRequest}}` | `RunState.input.featureRequest`   |
| `{{nodes.n_qa.passed}}`    | `RunState.nodes["n_qa"].passed`   |
| `{{nodes.pm.spec}}`        | output keyed by `outputKey: "pm"` |

Rules:

- Whitespace inside `{{ }}` is trimmed.
- Missing path → **terminal step error** (never silent null).
- Allowed helpers (v1): `default`, `json` — applied as `{{default nodes.n_x missing "—"}}`.
- Used in `inputMapping`, prompts, tool inputs, loop `whileCondition.field`, and HTTP tool URL/body templates.

### 3.4 Conditions (deterministic routing — v1)

Conditions are **structured JSON only**. Expression strings (e.g. `"{{x}} == true"`) are **not valid** in v1. AI-assisted natural-language → condition generation and CEL are **[SEAM]** (Phase 2); the stored artifact in v1 is always the structured form below.

**Leaf condition:**

```json
{ "field": "nodes.n_qa.passed", "op": "eq", "value": true }
```

**Composite:**

```json
{
  "all": [
    { "field": "nodes.n_qa.passed", "op": "eq", "value": true },
    { "field": "nodes.n_sec.criticalCount", "op": "eq", "value": 0 }
  ]
}
```

```json
{
  "any": [
    {
      "field": "nodes.n_qa.severity",
      "op": "in",
      "value": ["high", "critical"]
    },
    { "field": "nodes.n_qa.blocked", "op": "eq", "value": true }
  ]
}
```

**Supported operators (`op`):**

| op                       | `value` required | Semantics                                                  |
| ------------------------ | ---------------- | ---------------------------------------------------------- |
| `eq`                     | yes              | Strict equality                                            |
| `ne`                     | yes              | Strict inequality                                          |
| `gt`, `gte`, `lt`, `lte` | yes              | Numeric comparison (coerce numbers)                        |
| `contains`               | yes              | String substring or array element                          |
| `exists`                 | no               | Field resolves without error and is not `null`/`undefined` |
| `in`                     | yes              | `value` is array; field value is member                    |

Evaluation: resolve `field` via the templating path resolver against RunState; apply `op`. Decision nodes evaluate conditions **in array order**; the first match wins; else route to `defaultHandle`.

**Why conditions exist:** the canvas defines topology; runtime routing depends on data. Conditions are deterministic, fast, and reproducible. Fuzzy/judgment routing uses an **Agent** or **Team** (supervisor) node whose LLM chooses the path — not a condition.

### 3.5 Node types & `properties` schemas (8 MVP nodes — all executable)

| type             | properties (key fields)                                                                                            | output handles                       |
| ---------------- | ------------------------------------------------------------------------------------------------------------------ | ------------------------------------ |
| `trigger`        | `triggerType: "manual"\|"api"`, `inputSchema: JSONSchema7`                                                         | default                              |
| `agent`          | `agentRef: { agentId, version: "current"\|int }`, `promptOverride?`, `inputMapping?`, `outputKey?`                 | default                              |
| `team`           | `teamRef: { teamId }`, `mode: "sequential"\|"dynamic"`, `supervisorConfig?`, `inputMapping?`, `outputKey?`         | default                              |
| `decision`       | `conditions: [{ id, label, condition }]`, `defaultHandle: string`                                                  | one per condition `id` + `"default"` |
| `loop`           | `mode: "count"\|"while"`, `count?`, `maxIterations: int`, `whileCondition?`, `outputKey?`                          | `iterate`, `exit`                    |
| `parallel`       | `branches: [{ id, label }]`, `joinNodeId: nodeId`, `failurePolicy: "fail_fast"`, `joinPolicy: "all"`, `outputKey?` | one per `branches[].id`              |
| `human_approval` | `title`, `instructions`, `presentSchema?: JSONSchema7`, `editableFields?: string[]`, `timeoutSeconds?: int\|null`  | `approved`, `rejected`               |
| `tool`           | `toolRef: { toolId, version?: int }`, `config`, `inputMapping?`, `outputKey?`                                      | default                              |

#### 3.5.1 `trigger`

Emits `RunState.input` from run-start payload validated against `inputSchema`. No upstream dependencies.

#### 3.5.2 `agent`

Resolves `agentRef` at run-start into a pinned `agentVersionId` in `resolvedSpec`. Executes the ReAct harness (§3.8): model call(s), tool loop, guardrails. Writes structured output to `nodes[outputKey ?? nodeId]`. `inputMapping` maps templated fields into harness context.

#### 3.5.3 `team`

Teams are **non-versioned** — the graph node references `teamRef: { teamId }` only. At run-start the control plane snapshots the current team definition into `resolvedSpec.teamSnapshots[teamId]`:

```json
{
  "teamId": "t_…",
  "mode": "sequential",
  "members": [
    { "agentVersionId": "av_…", "role": "researcher", "order": 1 },
    { "agentVersionId": "av_…", "role": "writer", "order": 2 }
  ],
  "supervisorConfig": { "agentVersionId": "av_…", "strategy": "round_robin" }
}
```

**Run-scoped session memory:** team and agent nodes share `RunState.meta.sessionMemory`, keyed by node output key (`outputKey ?? nodeId`; stored in LangGraph checkpoint state, not `app` tables). Sequential mode passes turn results in order; dynamic mode uses the supervisor to pick the next member. Output merges to `nodes[outputKey ?? nodeId]`.

#### 3.5.4 `decision`

Pure router — no side effects. Evaluates structured conditions (§3.4); returns next `sourceHandle`. Example:

```json
{
  "id": "n_qa_gate",
  "type": "decision",
  "properties": {
    "conditions": [
      {
        "id": "pass",
        "label": "QA passed",
        "condition": { "field": "nodes.n_qa.passed", "op": "eq", "value": true }
      }
    ],
    "defaultHandle": "fail"
  }
}
```

Edges: `{ "source": "n_qa_gate", "target": "n_sec", "sourceHandle": "pass" }`, `{ "source": "n_qa_gate", "target": "n_dev", "sourceHandle": "fail" }`.

#### 3.5.5 `loop`

- **`count` mode:** iterate `count` times (or until `maxIterations`, whichever is lower).
- **`while` mode:** evaluate `whileCondition` (structured condition, §3.4) before each iteration; exit when false or `maxIterations` reached.
- **`iterate` handle:** back-edge to loop body. **`exit` handle:** proceeds when the loop completes.
- Loop body outputs accumulate; final iteration output is written to `nodes[outputKey ?? nodeId]`.

#### 3.5.6 `parallel`

Fan-out/fan-in executor:

```json
{
  "id": "n_parallel",
  "type": "parallel",
  "properties": {
    "branches": [
      { "id": "branch_a", "label": "Security scan" },
      { "id": "branch_b", "label": "Performance test" }
    ],
    "joinNodeId": "n_join",
    "failurePolicy": "fail_fast",
    "joinPolicy": "all"
  }
}
```

- Each `branches[].id` is a **sourceHandle** on outgoing edges to branch entry nodes.
- **`joinNodeId`** must reference a node reachable from **every** branch and must not be inside any single branch exclusively (convergence validation).
- **`failurePolicy`:** `"fail_fast"` only in MVP — first branch failure cancels siblings and fails the parallel step. (Additional policies are `[SEAM]`.)
- **`joinPolicy`:** `"all"` — join waits for every branch (only policy in v1).
- Branch partial outputs merge into RunState with **distinct keys**; key collisions across branches are a **validation error** at save time when detectable, otherwise a runtime terminal error.
- The join node is a no-op synchronizer; it may pass merged `nodes` through.

#### 3.5.7 `human_approval` (HITL)

Exact semantics (§4.5). On entry:

1. Build `presentPayload` from configured fields (templated against RunState).
2. `interrupt()` — checkpoint, emit `approval.requested`, set run `awaiting_approval`.
3. Worker **acks the current job** and releases the worker slot.

On resume (approval decision job): inject decision into checkpoint; route via `approved` or `rejected` handle. Writes `{ decision, comment, editedPayload?, decidedAt, decidedBy }` to `nodes[outputKey ?? nodeId]`.

#### 3.5.8 `tool`

Invokes a catalog tool (including HTTP — §3.9). `config` validated against the tool's JSON Schema. Result written to `nodes[outputKey ?? nodeId]`. Tool errors are returned to calling agents for self-correction; uncaught fatal errors fail the step.

**Example agent node:**

```json
{
  "id": "n_pm",
  "type": "agent",
  "position": { "x": 200, "y": 0 },
  "properties": {
    "agentRef": { "agentId": "a_pm", "version": "current" },
    "inputMapping": { "feature": "{{input.featureRequest}}" },
    "outputKey": "pm"
  }
}
```

### 3.6 Validation rules (client + server mirror)

Structural (JSON Schema) plus semantic:

- Exactly one reachable `trigger`; every non-trigger node reachable from it.
- No dangling edges; endpoints exist; `sourceHandle` valid for the source node type.
- **`decision`:** handles cover every `conditions[].id` plus `"default"`; each condition is valid structured JSON (§3.4).
- **`loop`:** `maxIterations` present and ≥ 1; `count` required in count mode; `whileCondition` required in while mode; body reachable via `iterate`.
- **`parallel`:** every `branches[].id` has ≥ 1 outgoing edge; `joinNodeId` exists and is reachable from all branch tips; no branch tip reaches `joinNodeId` before completing its path (DAG within branches).
- **`human_approval`:** both `approved` and `rejected` handles have edges (may target the same node).
- Referenced `agentId`, `teamId`, `toolId` exist; `"current"` resolves at validate-time for existence check.
- No unbounded cycles except through a `loop` node with `maxIterations`.
- Payload/size limits enforced (node count, depth, template length — edge case E18).
- Returns `{ valid: boolean, errors: [{ nodeId?, field?, message }] }` — same shape as RFC 7807 graph errors (§2.2).

### 3.7 Cross-language type strategy

Graph-spec + node schemas live as **JSON Schema** in a shared package (`schema/graph-spec.schema.json` + `$defs`). From it:

- **TypeScript** types generated for frontend and API.
- **Pydantic** models in the Python runtime validate at job consumption and execution.

RunState schema is versioned alongside graph-spec; breaking RunState changes bump `schemaVersion`.

### 3.8 Agent configuration & execution model

**Agent = LLM + harness + scaffolding.** Scaffolding lives in `agent_versions` (Doc 03); the runtime harness (LangGraph prebuilt ReAct + reliability layers) executes agent nodes.

Harness responsibilities: provider-native tool calling; run-scoped and agent-config memory; guardrails (recursion cap, token/cost budget, timeout); tool-error handling; OTel tracing. **[DECISION]** MVP uses prebuilt ReAct + our layers; custom per-agent `StateGraph` is `[SEAM]`.

Mapping: `system_prompt/role/goal` → system message; `model_provider/model_id/temperature` → model router; `agent_version_tools` → bound tools; `guardrails`/`retry_*`/`timeout` → loop caps.

### 3.9 HTTP tool contract (safe outbound HTTP)

Tools with `kind: "http"` (catalog-defined) execute outbound requests with SSRF protections:

| Rule                 | Value                                                                                                                                      |
| -------------------- | ------------------------------------------------------------------------------------------------------------------------------------------ |
| Allowed methods      | `GET`, `POST`, `PUT`, `PATCH`, `DELETE`                                                                                                    |
| Blocked destinations | RFC1918, link-local, metadata IPs (`169.254.169.254`), localhost, `.internal`, `.local` unless explicitly allowlisted in deployment config |
| Redirects            | Max 3; each hop re-validated                                                                                                               |
| Response size        | Max 1 MiB body                                                                                                                             |
| Timeout              | Default 30s (tool config may lower, not raise above 60s)                                                                                   |
| Headers              | Block `Host` override and auth headers from user config; inject service identity separately                                                |
| URL/body             | Templated via §3.3; must resolve to `https://` in production (http allowed in dev config only)                                             |

Violations → terminal `ToolError`, surfaced on the step (never retried as SSRF).

---

## 4. REST API Reference (`/api/v1`)

All request/response bodies are camelCase JSON.

### 4.1 Agents

| Method | Path                      | Purpose                                                   |
| ------ | ------------------------- | --------------------------------------------------------- |
| GET    | `/agents`                 | List (paginated)                                          |
| POST   | `/agents`                 | Create agent + initial version                            |
| GET    | `/agents/:id`             | Get agent + current version                               |
| PATCH  | `/agents/:id`             | Update metadata                                           |
| DELETE | `/agents/:id`             | Soft delete                                               |
| POST   | `/agents/:id/clone`       | Clone agent (+ latest version) → `{ agentId, versionId }` |
| POST   | `/agents/:id/versions`    | Create new immutable version                              |
| GET    | `/agents/:id/versions`    | List versions                                             |
| GET    | `/agents/:id/versions/:n` | Get version `n`                                           |

**Clone:** copies agent metadata and the latest (or specified) version's config/tools into a new agent id; name defaults to `"Copy of {name}"`.

### 4.2 Teams

| Method           | Path                 | Purpose                                   |
| ---------------- | -------------------- | ----------------------------------------- |
| GET/POST         | `/teams`             | List / create                             |
| GET/PATCH/DELETE | `/teams/:id`         | Get / update / soft delete                |
| PUT              | `/teams/:id/members` | Set members (`agentRef`, `role`, `order`) |

### 4.3 Workflows

| Method           | Path                         | Purpose                                                            |
| ---------------- | ---------------------------- | ------------------------------------------------------------------ |
| GET/POST         | `/workflows`                 | List / create                                                      |
| GET/PATCH/DELETE | `/workflows/:id`             | Get / update / soft delete                                         |
| POST             | `/workflows/:id/versions`    | Save new graph-spec version → `{ versionId, versionNumber }`       |
| GET              | `/workflows/:id/versions`    | List versions                                                      |
| GET              | `/workflows/:id/versions/:n` | Get version `n` (includes `graphSpec`)                             |
| POST             | `/workflows/:id/validate`    | Validate graph-spec (no save) → `{ valid, errors[] }`              |
| GET              | `/workflows/:id/export`      | Export bundle `{ meta, graphSpec, schemaVersion, exportedAt }`     |
| POST             | `/workflows/import`          | Import bundle → `{ workflowId, versionId }` (creates new workflow) |

**Export/import:** portable JSON bundle for backup and sharing. Import creates new entity ids; agent/team refs must exist or import returns `422` with unresolved refs listed.

### 4.4 Runs

| Method | Path               | Purpose                                                                                                                   |
| ------ | ------------------ | ------------------------------------------------------------------------------------------------------------------------- |
| POST   | `/runs`            | Start run `{ workflowId, version?, inputs }` + `Idempotency-Key` → `202` run body; duplicate key → `200` same body (§2.3) |
| GET    | `/runs`            | List (filter `workflowId`, `status`; paginated)                                                                           |
| GET    | `/runs/:id`        | Run detail + aggregates                                                                                                   |
| GET    | `/runs/:id/steps`  | Step timeline (paginated)                                                                                                 |
| POST   | `/runs/:id/cancel` | Request cancel → `202 { runId, status: "cancelRequested" }`                                                               |

**Run start:** API validates inputs against trigger `inputSchema`, builds `resolvedSpec` (pinned agent versions + team snapshots), writes `runs` row (`queued`), enqueues **`start` job** (§6), returns `202` with the run body. Retries with the same `Idempotency-Key` return `200` with that same body.

### 4.5 Approvals (HITL — exact semantics)

| Method | Path                        | Purpose                                                                                                                                 |
| ------ | --------------------------- | --------------------------------------------------------------------------------------------------------------------------------------- |
| GET    | `/approvals?status=pending` | HITL inbox (paginated)                                                                                                                  |
| GET    | `/approvals/:id`            | Detail: `{ approvalId, runId, stepId, nodeId, title, instructions, presentPayload, editableSchema, editableFields, status, createdAt }` |
| POST   | `/approvals/:id/decision`   | Submit decision + `Idempotency-Key`                                                                                                     |

**Decision request body:**

```json
{
  "action": "approve",
  "comment": "LGTM",
  "editedPayload": { "deployTarget": "staging" }
}
```

| `action`  | Behavior                                                                                                                                          |
| --------- | ------------------------------------------------------------------------------------------------------------------------------------------------- |
| `approve` | Resume run; route `human_approval` → `approved` handle; record decision on step + RunState                                                        |
| `reject`  | Resume run; route → `rejected` handle; run continues (may fail downstream) unless graph ends                                                      |
| `edit`    | Same as `approve` but **`editedPayload` required**; merged into `presentPayload` per `editableFields` / `editableSchema` validation before resume |

**Idempotency:** repeating the same `Idempotency-Key` with the same body after success returns `200` with the original result; the run is **not** double-resumed. A decision on an already-decided approval returns `409` unless the idempotency key matches the original request.

**State guards:** only `pending` approvals accept decisions; run must be `awaiting_approval`. API enqueues exactly one **`resume` job** (§6) with `{ approvalId, action, editedPayload, comment, idempotencyKey }`.

### 4.6 Templates, Tools, Providers

| Method | Path                         | Purpose                                                  |
| ------ | ---------------------------- | -------------------------------------------------------- |
| GET    | `/templates`                 | List bundled templates                                   |
| GET    | `/templates/:id`             | Template detail                                          |
| POST   | `/templates/:id/instantiate` | Clone into concrete agents + workflow → `{ workflowId }` |
| GET    | `/tools`                     | Tool catalog + config schemas                            |
| GET    | `/providers`                 | Providers + available models                             |
| GET    | `/health`                    | Liveness/readiness                                       |

### 4.7 Public consumer API [SEAM auth, contract fixed]

For external systems triggering workflows without the full UI session:

| Method | Path                                   | Purpose                                                                                                       |
| ------ | -------------------------------------- | ------------------------------------------------------------------------------------------------------------- |
| GET    | `/public/workflows/:id/trigger-schema` | Return trigger node's `inputSchema` + `schemaVersion` + workflow metadata                                     |
| POST   | `/public/workflows/:id/trigger`        | Start run `{ inputs }` + API key + `Idempotency-Key` → `202` run body; duplicate key → `200` same body (§2.3) |

Rate limits per §2.7. Auth seam: `X-API-Key` header (Phase 2); MVP may allow unauthenticated local access.

---

## 5. WebSocket / Realtime API

- **Transport:** Socket.IO namespace `/runs` (NestJS gateway).
- **Subscribe:** client emits `subscribe { runId }` → joins room `run:{runId}`.
- **Envelope:** every server→client message uses the canonical event envelope (§6.3):

```json
{
  "schemaVersion": "1.0",
  "eventId": "019bbf7a-5c01-7d63-9ab7-a7fa83d4a992",
  "runId": "r_…",
  "sequence": 42,
  "type": "step.progress",
  "occurredAt": "2026-07-22T12:00:00.000Z",
  "traceId": "…",
  "data": {
    "stepId": "s_…",
    "nodeId": "n_pm",
    "kind": "token",
    "delta": " world"
  }
}
```

`eventId` is a runtime-generated UUIDv7 and is stored directly as `event_inbox.id`.

| `type`               | `data` (key fields)                                                                |
| -------------------- | ---------------------------------------------------------------------------------- |
| `run.status`         | `{ status, previousStatus? }` — projected from runtime `run.status_changed` (§6.3) |
| `step.started`       | `{ stepId, nodeId, nodeType, name }`                                               |
| `step.progress`      | `{ stepId, nodeId, kind: "token"\|"log"\|"metric", delta, metrics? }`              |
| `step.finished`      | `{ stepId, status, tokens, costUsd, latencyMs, outputSummary? }`                   |
| `approval.requested` | `{ approvalId, stepId, nodeId, title, presentPayload, editableSchema }`            |
| `run.finished`       | `{ status, totals: { tokens, costUsd, durationMs } }`                              |
| `run.error`          | `{ code, message, stepId?, nodeId? }`                                              |

- **`sequence`** is monotonic per `runId`, assigned by the **runtime** via Redis `INCR` before `XADD` to `aios:run:events` (§6.3). The API validates and forwards; it never assigns sequence. Clients may detect gaps and reconcile.
- On reconnect: re-subscribe; fetch `GET /runs/:id` + `/steps` (DB is source of truth; WS is fast path — E19).

---

## 6. Control-Plane ↔ Runtime Protocol (Redis)

### 6.1 Job stream (dispatch) — `aios:run:jobs`

Redis **Stream**, consumer group `runtime-workers`. **At-least-once** delivery; handlers must be idempotent (checkpoint is execution truth).

**Job record:**

```json
{
  "jobId": "019bbf7a-5c01-7d63-9ab7-a7fa83d4a991",
  "type": "start",
  "runId": "r_abc",
  "workflowVersionId": "wv_…",
  "resolvedSpec": {
    "schemaVersion": "1.0",
    "nodes": [],
    "edges": [],
    "agentPins": {},
    "teamSnapshots": {}
  },
  "inputs": {},
  "traceId": "…",
  "enqueuedAt": "2026-07-22T12:00:00.000Z"
}
```

| `type`   | Payload fields                                                         | Semantics                               |
| -------- | ---------------------------------------------------------------------- | --------------------------------------- |
| `start`  | `resolvedSpec`, `inputs`                                               | Begin or continue-from-queued execution |
| `resume` | `approvalId`, `action`, `editedPayload?`, `comment?`, `idempotencyKey` | HITL resume after checkpoint            |
| `cancel` | —                                                                      | Cooperative cancel (see below)          |

**`jobId` format:** an application-generated UUIDv7, stored directly as `job_outbox.id`.
**Outbox:** `job_outbox` allows **multiple rows per run** (`start`, `resume`, `cancel`, …). Columns:
`id`, `run_id`, `job_type` (wire `type`), `dedup_key` (wire `dedupKey`), `payload_hash`
(wire `payloadHash`), and `status`. The API commits the outbox row, then `XADD`s to Redis
(transactional outbox). Workers track processed `jobId`s in checkpoint meta; duplicate stream delivery →
no-op ack.

**Secrets:** jobs do **not** carry `secretsRef`. Workers resolve provider credentials from configured environment aliases (`OPENAI_API_KEY`, etc.) and deployment secret store at invocation time. Secrets never appear in `resolvedSpec`, jobs, checkpoints, or events (NFR-SE-1).

### 6.2 Cancel — one durable job + pub/sub hint

`POST /runs/:id/cancel` performs **both**:

1. **Durable:** enqueue `{ type: "cancel", jobId: "<uuidv7>", runId }` on `aios:run:jobs`
   (source of truth; survives restarts).
2. **Hint:** publish `{ runId, signal: "cancel" }` on `aios:run:control` (pub/sub) for low-latency interrupt between steps.

The executing worker: on pub/sub hint or cancel job, sets a cancel flag; between steps checks flag → checkpoint → transition run to `canceled` → emit events → ack job. If no worker is active, cancel job is picked up on claim and marks the run `canceled` without execution.

### 6.3 Event stream (runtime → control plane) — `aios:run:events`

Redis **Stream**, consumer group `api-consumers`. Every entry is the **canonical envelope**:

```json
{
  "schemaVersion": "1.0",
  "eventId": "019bbf7a-5c01-7d63-9ab7-a7fa83d4a992",
  "runId": "r_…",
  "sequence": 1,
  "type": "step.started",
  "occurredAt": "2026-07-22T12:00:00.000Z",
  "traceId": "…",
  "data": {
    "stepId": "s_…",
    "nodeId": "n_pm",
    "nodeType": "agent",
    "name": "PM Agent"
  }
}
```

| `type`               | `data`                                                                   |
| -------------------- | ------------------------------------------------------------------------ |
| `run.status_changed` | `{ status, previousStatus? }`                                            |
| `step.started`       | `{ stepId, nodeId, nodeType, name, inputSummary? }`                      |
| `step.progress`      | `{ stepId, nodeId, kind, delta, metrics? }`                              |
| `step.finished`      | `{ stepId, status, outputSummary?, tokens, costUsd, latencyMs, error? }` |
| `approval.requested` | `{ approvalId, stepId, nodeId, title, presentPayload, editableSchema }`  |
| `run.finished`       | `{ status, totalTokens, totalCostUsd, durationMs }`                      |

**Sequence ownership:** before each `XADD`, the runtime assigns `sequence` with
`INCR aios:run:seq:{runId}` and sets it on the envelope. Wire field `sequence` maps to DB column
`sequence_no` (§2.1).

**Event inbox & projection:** the API consumer group reads events idempotently by `eventId` (inbox table
`event_inbox`: `id` PK mapped from wire `eventId`, `run_id`, `sequence_no`, `received_at`; projection
completion is recorded in `processed_events.processed_at`). The API **never assigns** sequence — it validates
monotonic order, inbox-dedups, and applies in order. On first sight:

1. Inbox-dedup by `eventId`; reject or DLQ out-of-order `sequence` gaps after retry budget.
2. Persist projection (`run_steps`, update `runs` aggregates via subscribers) with `sequence_no`.
3. Forward envelope to WebSocket room (remap types per table below).
4. `XACK` the stream entry.

**Runtime → WebSocket type mapping** (intentional; only these differ):

| Runtime event `type` | WebSocket `type` |
| -------------------- | ---------------- |
| `run.status_changed` | `run.status`     |

All other event types pass through unchanged (`step.started`, `step.progress`, `step.finished`, `approval.requested`, `run.finished`, `run.error` on WS only when projected from terminal runtime events).

**DLQ:** after `MAXDELIVERY` failures, entries move to `aios:run:events:dlq` with `{ originalId, event, error, failedAt }`. Ops tooling replays DLQ manually; no silent drop.

### 6.4 Runtime HTTP (control/introspection only)

FastAPI: `GET /health`, `GET /runs/:id/state` (debug RunState snapshot). Execution is queue-driven, not HTTP-driven.

---

## 7. Model Router Contract

Provider-agnostic interface for agent execution:

```typescript
interface ModelRouterInvoke {
  provider: "openai" | "anthropic" | "ollama" | "fake"; // "fake" — test-only (see below)
  model: string;
  messages: Message[];
  temperature?: number;
  maxTokens?: number;
  tools?: ToolDefinition[];
  timeout?: number;
  stream?: boolean;
  traceId?: string;
}

interface ModelRouterResult {
  content: string | null;
  toolCalls?: ToolCall[];
  usage: { promptTokens: number; completionTokens: number; costUsd: number };
  latencyMs: number;
}
```

- **Cost:** `costUsd = promptTokens × priceIn + completionTokens × priceOut` from per-model price table; Ollama/local = `0`; `fake` = `0`.
- **Streaming:** when `stream: true`, emit `step.progress` events with `kind: "token"` per delta.
- **Retries:** exponential backoff + jitter; per-provider circuit breaker (E4).
- **Trace:** all invocations create OTel spans parented to `traceId`.
- **Test-only fake provider:** `provider: "fake"` returns deterministic canned responses for integration
  tests. Enabled **only** when `AIOS_ENABLE_FAKE_MODEL=true`. It is **never** listed by `GET /providers` in
  production or when the flag is off; attempting `fake` without the flag → router error.
- `[SEAM]` additional providers via interface; LiteLLM-style gateway later.

---

## 8. Example End-to-End Flow (SDLC template)

1. `POST /templates/sdlc/instantiate` → agents + workflow → `{ workflowId }`.
2. `POST /runs { workflowId, inputs: { featureRequest: "…" } }` + `Idempotency-Key` → `202` run body; API writes `runs(queued)`, `resolvedSpec`, outbox → `start` job. Retries with the same key → `200` with the same body.
3. Worker consumes job → compiles graph-spec → executes nodes; emits enveloped `step.*` / `step.progress` events; API projects + WS forwards.
4. QA **`decision`** node evaluates `{ field: "nodes.n_qa.passed", op: "eq", value: true }` → routes to Security or back to Developer (loop cap).
5. **`human_approval`** → interrupt + checkpoint; API `awaiting_approval` + `approval.requested`.
6. Reviewer `POST /approvals/{id}/decision { action: "approve" }` + idempotency key → API enqueues `resume` job → worker resumes → DevOps → `run.finished(completed)`.
7. Cancel path: `POST /runs/{id}/cancel` → cancel job + pub/sub hint → worker aborts between steps → runtime `run.status_changed(canceled)` → API projects + WS `run.status`.

---

## 9. Security & Cross-Cutting Seams

- **Auth [SEAM]:** bearer/API-key + `workspaceId` scoping (Phase 2); public consumer keys separate class.
- **Secrets:** env/deployment aliases only; workers resolve at call time; never in specs, jobs, or events; redaction on logs/traces (E17).
- **Rate limiting:** contract in §2.7; enforcement Phase 2.
- **SSRF:** HTTP tool limits in §3.9.
- **Governance plane [SEAM]:** policy check between API and runtime.

---

## 10. Decisions (v1.1 — approved)

| Topic                  | Decision                                                                                                                                                                                                                  |
| ---------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| API style              | REST + Socket.IO; public consumer trigger endpoints defined (§4.7)                                                                                                                                                        |
| Wire vs DB             | camelCase on wire; snake_case columns in PostgreSQL (§2.1)                                                                                                                                                                |
| RunState               | `{ input, nodes, meta }`; outputs at `nodes[outputKey \|\| nodeId]`; `meta` = `runId`, `workflowVersionId`, `schemaVersion`, `startedAt`, `steps`, `tokens`, `costUsd`, `traceId`, `loopCounters`, `sessionMemory` (§3.2) |
| Templating             | `{{nodes.n_qa.passed}}` path syntax; safe subset only (§3.3)                                                                                                                                                              |
| Conditions             | Structured leaf/composite JSON; ops `eq/ne/gt/gte/lt/lte/contains/exists/in`; **no expression strings** in v1 (§3.4)                                                                                                      |
| AI condition gen / CEL | **[SEAM]** Phase 2 — must compile to §3.4 when enabled                                                                                                                                                                    |
| Parallel               | `failurePolicy: "fail_fast"` (MVP only); `joinPolicy: "all"`; convergence validated (§3.5.6)                                                                                                                              |
| Events                 | Runtime assigns `sequence` (Redis INCR before XADD); wire `sequence` → DB `sequence_no`; API validates/forwards only (§5, §6.3)                                                                                           |
| WS mapping             | Runtime `run.status_changed` → WebSocket `run.status` (§6.3)                                                                                                                                                              |
| Run idempotency        | First `POST /runs` → `202`; duplicate `Idempotency-Key` → `200` same run body (§2.3, §4.4)                                                                                                                                |
| Jobs                   | Durable Redis Stream; `jobId` = `job_outbox.id`; multiple rows per run; `dedupKey` + `payloadHash`; transactional outbox (§6.1)                                                                                           |
| Cancel                 | One durable `cancel` job **plus** pub/sub hint (§6.2)                                                                                                                                                                     |
| Projections            | Event inbox by `eventId`; DLQ for poison events (§6.3)                                                                                                                                                                    |
| Teams                  | Non-versioned `teamRef: { teamId }`; snapshot = `teamId` + `members` + `supervisorConfig` (no `teamVersionId`); `sessionMemory` in RunState meta (§3.5.3)                                                                 |
| HITL                   | Exact approve/reject/edit semantics; idempotent decisions (§4.5)                                                                                                                                                          |
| Secrets                | Removed from job payload; worker-side env resolution (§6.1)                                                                                                                                                               |
| Progress               | `step.progress` on WS and event stream (§5, §6.3)                                                                                                                                                                         |
| Graph errors           | RFC 7807 with `nodeId` + `field` (§2.2)                                                                                                                                                                                   |
| HTTP tools             | SSRF limits and size/time caps (§3.9)                                                                                                                                                                                     |
| Agent harness          | LangGraph prebuilt ReAct + reliability layers; custom loop `[SEAM]` (§3.8)                                                                                                                                                |
| Model router           | `fake` provider test-only behind explicit flag; never in production `GET /providers` (§7)                                                                                                                                 |
| All 8 nodes            | Executable contracts defined (§3.5); API surface complete for implementation (§4)                                                                                                                                         |

**Open:** none blocking v1.1 implementation.
