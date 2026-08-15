# AIOS — Design Doc 3: Database Design

| Field     | Value                                                                                             |
| --------- | ------------------------------------------------------------------------------------------------- |
| Document  | 03 — Database Design                                                                              |
| Project   | AI Agent Operating System (AIOS)                                                                  |
| Status    | v1.1 (Approved)                                                                                   |
| Depth     | Formal / thorough (ERD + entity dictionary)                                                       |
| Traces to | [01 — Requirements](01-requirements-and-scope.md), [02 — Architecture](02-system-architecture.md) |
| Next doc  | 04 — API & Integration Design                                                                     |

> Scope: the **MVP** relational schema for the six core capability areas, plus designed-in **[SEAM]**
> columns/tables for
> deferred capabilities (multi-tenancy, connectors, governance). DB = **PostgreSQL**; API domain schema via
> **TypeORM**; runtime checkpoints via **LangGraph PostgresSaver** in a separate schema.

---

## 1. Purpose

Define the persistent data model: entities, relationships, keys, constraints, enums, indexes, versioning,
denormalization, migrations, and lifecycle — traceable to the requirements (Agents/Teams/Workflows/Runs/HITL)
and consistent with the architecture (control plane owns domain state; runtime owns checkpoint state).

## 2. Conventions & Standards

- **Engine:** PostgreSQL 16.
- **Schemas:** `app` (API/TypeORM-owned domain) and `langgraph` (runtime checkpoint tables, owned by PostgresSaver). The API never writes `langgraph`; the runtime never writes `app` domain tables (it emits events; the API persists projections).
- **Naming:** **SnakeNamingStrategy** — snake_case tables (plural) and columns; FKs `<entity>_id`.
- **Primary keys:** UUID **v7** generated in **application code** (NestJS services) before insert — time-ordered and index-friendly. Do **not** rely on a Postgres `uuidv7()` default unless the `pg_uuidv7` (or equivalent) extension is explicitly installed and version-pinned in a dedicated DDL migration. High-volume `run_steps` may use `bigint` identity if needed (perf note in §15).
- **Timestamps:** `created_at`, `updated_at` as `timestamptz`; UTC. Every mutable entity carries both; immutable version rows carry `created_at` only.
- **JSON:** `jsonb` for flexible/structured blobs (graph-spec, properties, payloads).
- **Enums:** Postgres enum types (or check-constrained varchar) — **no magic strings** (backend guideline).
- **Module ownership:** each entity is registered in its owning NestJS module's `TypeOrmModule.forFeature([])`; **no cross-module repositories** — modules collaborate via services and domain events only.
- **Denormalized fields:** maintained by **TypeORM subscribers** registered in the **same module as the entity they update**, using the **active transaction's `EntityManager`** and **race-safe recomputation** (see §9). Services never manually increment counters or patch denormalized pointers.
- **Migrations:** **DDL and DML separated** (DDL auto-commits; a failed DML must not leave partial DDL). LangGraph checkpoint DDL is a **separate migration track** owned by the runtime bootstrap (PostgresSaver), not mixed with `app` DDL.
- **Soft delete:** `deleted_at` (nullable) on user-facing entities (agents/workflows/teams/templates); active-name uniqueness enforced via **partial unique indexes** (`WHERE deleted_at IS NULL`). Runs/steps are operational history — no soft delete on runs; step rows are **mutable-until-terminal projections** (see §5.11).

## 3. Ownership Map

| Schema      | Tables                                                                                                                                                                                                                      | Owner                             | Migration track                              |
| ----------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------- | -------------------------------------------- |
| `app`       | workspaces, agents, agent_versions, tools, agent_version_tools, teams, team_members, workflows, workflow_versions, runs, run_steps, approval_requests, templates, secrets (seam), job_outbox, event_inbox, processed_events | Control-Plane API (TypeORM)       | `app` DDL + DML migrations (NestJS/TypeORM)  |
| `langgraph` | checkpoints, checkpoint_blobs, checkpoint_writes, checkpoint_migrations                                                                                                                                                     | Runtime (LangGraph PostgresSaver) | Runtime-coordinated DDL only; API reads none |

### 3.1 TypeORM module ↔ entity map

| NestJS module        | Entities owned                                             | Subscribers (same module)        |
| -------------------- | ---------------------------------------------------------- | -------------------------------- |
| WorkspacesModule     | workspaces                                                 | —                                |
| AgentsModule         | agents, agent_versions, agent_version_tools                | AgentVersionSubscriber           |
| ToolsModule          | tools                                                      | —                                |
| TeamsModule          | teams, team_members                                        | —                                |
| WorkflowsModule      | workflows, workflow_versions                               | WorkflowVersionSubscriber        |
| RunsModule           | runs, run_steps, job_outbox, event_inbox, processed_events | RunSubscriber, RunStepSubscriber |
| HitlModule           | approval_requests                                          | —                                |
| TemplatesModule      | templates                                                  | —                                |
| SecretsModule (seam) | secrets                                                    | —                                |

Subscribers **must not** inject repositories from other modules. Cross-module effects (e.g., incrementing `workflows.run_count`) are triggered only when the owning module's subscriber runs inside the same transaction as the insert that caused the change, using `event.manager` — never via `@InjectRepository` from another module.

## 4. Entity-Relationship Diagram

```mermaid
erDiagram
  WORKSPACES ||--o{ AGENTS : contains
  WORKSPACES ||--o{ TEAMS : contains
  WORKSPACES ||--o{ WORKFLOWS : contains
  WORKSPACES ||--o{ RUNS : contains
  WORKSPACES ||--o{ SECRETS : contains

  AGENTS ||--o{ AGENT_VERSIONS : "has versions"
  AGENTS ||--o| AGENT_VERSIONS : "current_version"
  AGENT_VERSIONS ||--o{ AGENT_VERSION_TOOLS : configures
  TOOLS ||--o{ AGENT_VERSION_TOOLS : "referenced by"

  TEAMS ||--o{ TEAM_MEMBERS : has
  AGENTS ||--o{ TEAM_MEMBERS : "included as"
  AGENT_VERSIONS ||--o{ TEAM_MEMBERS : "pinned version"

  WORKFLOWS ||--o{ WORKFLOW_VERSIONS : "has versions"
  WORKFLOWS ||--o| WORKFLOW_VERSIONS : "current_version"
  WORKFLOWS ||--o{ RUNS : "executed as"
  WORKFLOW_VERSIONS ||--o{ RUNS : "compiled from"

  RUNS ||--o{ RUN_STEPS : contains
  RUN_STEPS ||--o| RUN_STEPS : "parent_step"
  RUNS ||--o{ APPROVAL_REQUESTS : raises
  RUN_STEPS ||--o| APPROVAL_REQUESTS : "at step"

  RUNS ||--o{ JOB_OUTBOX : "enqueue jobs (start/resume/cancel)"
  RUNS ||--o{ EVENT_INBOX : "ingest events"
  EVENT_INBOX ||--o| PROCESSED_EVENTS : "exactly-once"

  TEMPLATES ||..o{ WORKFLOWS : "instantiates (DML)"
  TEMPLATES ||..o{ AGENTS : "instantiates (DML)"

  AGENTS {
    uuid id PK
    uuid workspace_id FK
    string name
    uuid current_version_id FK "nullable until 2nd phase"
    int version_count
    timestamptz created_at
  }
  AGENT_VERSIONS {
    uuid id PK
    uuid agent_id FK
    int version_number
    string role
    text system_prompt
    enum model_provider
    string model_id
    numeric temperature
    enum memory_type
    jsonb guardrails
  }
  WORKFLOWS {
    uuid id PK
    uuid workspace_id FK
    string name
    uuid current_version_id FK "nullable until 2nd phase"
    int version_count
    int run_count
  }
  WORKFLOW_VERSIONS {
    uuid id PK
    uuid workflow_id FK
    int version_number
    jsonb graph_spec
    string schema_version
  }
  RUNS {
    uuid id PK
    uuid workspace_id FK
    uuid workflow_id FK
    uuid workflow_version_id FK
    enum status
    enum trigger_type
    jsonb inputs
    jsonb resolved_spec
    jsonb guardrails_snapshot
    string trace_id
    bigint event_sequence
    string idempotency_key
    int total_tokens
    numeric total_cost_usd
    int duration_ms
  }
  RUN_STEPS {
    uuid id PK
    uuid run_id FK
    string node_id
    enum node_type
    enum status
    int attempt
    uuid parent_step_id FK
    string span_id
    jsonb input
    jsonb output
    int tokens
    numeric cost_usd
    int latency_ms
  }
  APPROVAL_REQUESTS {
    uuid id PK
    uuid run_id FK
    uuid run_step_id FK
    enum status
    jsonb payload
    jsonb edited_payload
    string decided_by
    timestamptz decided_at
  }
  JOB_OUTBOX {
    uuid id PK "wire jobId"
    uuid run_id FK
    enum job_type
    string dedup_key
    jsonb payload
    string payload_hash
    enum status
    int publish_attempts
    timestamptz available_at
    timestamptz published_at
    text last_error
    timestamptz created_at
    timestamptz updated_at
  }
  EVENT_INBOX {
    uuid id PK
    uuid run_id FK
    bigint sequence_no "wire field sequence"
    string event_type
    jsonb payload
  }
```

## 5. Entity Dictionary

### 5.1 workspaces [SEAM: multi-tenancy]

Single default workspace in MVP; all top-level entities carry `workspace_id` for future multi-tenant scoping.

| Column                  | Type        | Notes                  |
| ----------------------- | ----------- | ---------------------- |
| id                      | uuid PK     | v7, app-generated      |
| name                    | varchar     | unique globally in MVP |
| created_at / updated_at | timestamptz |                        |

### 5.2 agents

| Column                               | Type                     | Notes                                                                        |
| ------------------------------------ | ------------------------ | ---------------------------------------------------------------------------- |
| id                                   | uuid PK                  | app-generated v7                                                             |
| workspace_id                         | uuid FK → workspaces     | default workspace in MVP                                                     |
| name                                 | varchar                  | unique per (workspace_id, name) among **active** rows — partial unique index |
| description                          | text                     | null                                                                         |
| current_version_id                   | uuid FK → agent_versions | **nullable**; set in phase 2 of create-version transaction (§8)              |
| version_count                        | int                      | denorm (AgentVersionSubscriber), default 0                                   |
| created_at / updated_at / deleted_at | timestamptz              | soft delete                                                                  |

**Partial unique index:** `UNIQUE (workspace_id, name) WHERE deleted_at IS NULL`.

### 5.3 agent_versions (immutable)

| Column           | Type                | Notes                                                                                                 |
| ---------------- | ------------------- | ----------------------------------------------------------------------------------------------------- |
| id               | uuid PK             | app-generated v7                                                                                      |
| agent_id         | uuid FK → agents    | ON DELETE RESTRICT                                                                                    |
| version_number   | int                 | unique per (agent_id, version_number)                                                                 |
| role             | varchar             |                                                                                                       |
| goal             | text                |                                                                                                       |
| system_prompt    | text                |                                                                                                       |
| model_provider   | enum model_provider | openai / anthropic / ollama / **fake** (test-only; production API hides and rejects unless test flag) |
| model_id         | varchar             | e.g. gpt-x, claude-x, llama3                                                                          |
| temperature      | numeric(3,2)        | check 0–2                                                                                             |
| max_tokens       | int                 | null                                                                                                  |
| memory_type      | enum memory_type    | none / session (+ seam values)                                                                        |
| retry_max        | int                 | default 0                                                                                             |
| retry_backoff_ms | int                 | default 0                                                                                             |
| timeout_seconds  | int                 | null                                                                                                  |
| guardrails       | jsonb               | max tokens/steps/etc overrides                                                                        |
| created_at       | timestamptz         |                                                                                                       |
| created_by       | varchar             | null in MVP (single user)                                                                             |

**Composite FK from agents:** `agents.current_version_id` references `agent_versions(id)` with an additional application-level invariant (enforced by subscriber + optional deferrable FK pattern): `(agent_id)` on the version row must match `agents.id`. Implemented as composite FK `(current_version_id, id)` on self-join via unique `(id, agent_id)` on `agent_versions` — see §10.1.

### 5.4 tools (catalog, seeded via DML)

| Column        | Type           | Notes                        |
| ------------- | -------------- | ---------------------------- |
| id            | uuid PK        | app-generated v7             |
| key           | varchar        | unique (e.g. `http_request`) |
| name          | varchar        |                              |
| description   | text           |                              |
| kind          | enum tool_kind | builtin / http / mcp [seam]  |
| config_schema | jsonb          | JSON Schema for tool config  |
| created_at    | timestamptz    |                              |

### 5.5 agent_version_tools (join)

| Column           | Type                     | Notes                 |
| ---------------- | ------------------------ | --------------------- |
| id               | uuid PK                  | app-generated v7      |
| agent_version_id | uuid FK → agent_versions |                       |
| tool_id          | uuid FK → tools          |                       |
| config           | jsonb                    | per-agent tool config |

**Unique:** `(agent_version_id, tool_id)`.

### 5.6 teams

| Column                               | Type                 | Notes                                                             |
| ------------------------------------ | -------------------- | ----------------------------------------------------------------- |
| id                                   | uuid PK              | app-generated v7                                                  |
| workspace_id                         | uuid FK → workspaces |                                                                   |
| name                                 | varchar              | unique per workspace among **active** rows — partial unique index |
| description                          | text                 | null                                                              |
| supervisor_config                    | jsonb                | supervisor prompt/model/strategy                                  |
| created_at / updated_at / deleted_at | timestamptz          | soft delete                                                       |

**Partial unique index:** `UNIQUE (workspace_id, name) WHERE deleted_at IS NULL`.

> Teams are non-versioned in MVP; run reproducibility comes from `runs.resolved_spec` team roster snapshot (§7). Team versioning is a [SEAM].

### 5.7 team_members

| Column           | Type                     | Notes                                                       |
| ---------------- | ------------------------ | ----------------------------------------------------------- |
| id               | uuid PK                  | app-generated v7                                            |
| team_id          | uuid FK → teams          | ON DELETE CASCADE                                           |
| agent_id         | uuid FK → agents         | ON DELETE RESTRICT                                          |
| agent_version_id | uuid FK → agent_versions | null = resolve to agent's `current_version_id` at run start |
| role_in_team     | varchar                  |                                                             |
| position         | int                      | ordering within team                                        |

**Unique:** `(team_id, agent_id)` — each agent appears at most once per team.

**Composite agent/version FK:** when `agent_version_id` is not null, it must belong to `agent_id`. Enforced via unique `(id, agent_id)` on `agent_versions` and composite FK `(agent_version_id, agent_id) REFERENCES agent_versions(id, agent_id)` (§10.1).

### 5.8 workflows

| Column                               | Type                        | Notes                                                             |
| ------------------------------------ | --------------------------- | ----------------------------------------------------------------- |
| id                                   | uuid PK                     | app-generated v7                                                  |
| workspace_id                         | uuid FK → workspaces        |                                                                   |
| name                                 | varchar                     | unique per workspace among **active** rows — partial unique index |
| description                          | text                        | null                                                              |
| current_version_id                   | uuid FK → workflow_versions | **nullable**; set in phase 2 of create-version transaction (§8)   |
| version_count                        | int                         | denorm (WorkflowVersionSubscriber)                                |
| run_count                            | int                         | denorm (RunSubscriber)                                            |
| created_at / updated_at / deleted_at | timestamptz                 | soft delete                                                       |

**Partial unique index:** `UNIQUE (workspace_id, name) WHERE deleted_at IS NULL`.

### 5.9 workflow_versions (immutable)

| Column         | Type                | Notes                                    |
| -------------- | ------------------- | ---------------------------------------- |
| id             | uuid PK             | app-generated v7                         |
| workflow_id    | uuid FK → workflows | ON DELETE RESTRICT                       |
| version_number | int                 | unique per (workflow_id, version_number) |
| graph_spec     | jsonb               | nodes+edges+properties (Doc 04 schema)   |
| schema_version | varchar             | graph-spec schema version                |
| created_at     | timestamptz         |                                          |
| created_by     | varchar             | null in MVP                              |

**Composite FK from workflows:** same pattern as agents — unique `(id, workflow_id)` on `workflow_versions`.

### 5.10 runs

| Column                   | Type                        | Notes                                                                                     |
| ------------------------ | --------------------------- | ----------------------------------------------------------------------------------------- |
| id                       | uuid PK                     | app-generated v7; equals LangGraph `thread_id`                                            |
| workspace_id             | uuid FK → workspaces        |                                                                                           |
| workflow_id              | uuid FK → workflows         |                                                                                           |
| workflow_version_id      | uuid FK → workflow_versions | exact version executed                                                                    |
| status                   | enum run_status             | queued / running / awaiting_approval / completed / failed / canceled / halted_budget      |
| trigger_type             | enum trigger_type           | manual / api (+ schedule / event seam)                                                    |
| inputs                   | jsonb                       | trigger inputs                                                                            |
| resolved_spec            | jsonb                       | snapshot: compiled graph-spec + **pinned agent versions** + **team roster snapshot** (§7) |
| guardrails_snapshot      | jsonb                       | effective run-level guardrails frozen at start (budget caps, max steps, etc.)             |
| trace_id                 | varchar                     | OTel/Phoenix trace id for deep-link                                                       |
| event_sequence           | bigint                      | monotonic per run; last applied inbox sequence (starts 0)                                 |
| idempotency_key          | varchar                     | unique per workspace when not null (§10)                                                  |
| total_tokens             | int                         | denorm (RunStepSubscriber)                                                                |
| total_cost_usd           | numeric(12,4)               | denorm (RunStepSubscriber)                                                                |
| duration_ms              | int                         | denorm on terminal status                                                                 |
| error                    | jsonb                       | null; terminal error detail                                                               |
| started_at / finished_at | timestamptz                 |                                                                                           |
| created_at / updated_at  | timestamptz                 | `updated_at` bumped on status/sequence/denorm changes                                     |

**Workspace/workflow/version consistency:** composite FK `(workflow_id, workflow_version_id, workspace_id)` ensures the version belongs to the workflow and workspace (§10.2).

**Idempotency:** partial unique index `UNIQUE (workspace_id, idempotency_key) WHERE idempotency_key IS NOT NULL`.

### 5.11 run_steps

| Column                   | Type                                  | Notes                                                                           |
| ------------------------ | ------------------------------------- | ------------------------------------------------------------------------------- |
| id                       | uuid PK (or bigint identity at scale) | app-generated v7 in MVP                                                         |
| run_id                   | uuid FK → runs                        | ON DELETE CASCADE                                                               |
| node_id                  | varchar                               | node id from graph-spec                                                         |
| node_type                | enum node_type                        | trigger / agent / team / decision / loop / parallel / human_approval / tool     |
| name                     | varchar                               | display label                                                                   |
| status                   | enum step_status                      | pending / running / succeeded / failed / skipped / awaiting_approval / canceled |
| attempt                  | int                                   | retry attempt no., default 1                                                    |
| parent_step_id           | uuid FK → run_steps                   | null; nesting for parallel/loop                                                 |
| span_id                  | varchar                               | OTel span id for Phoenix step deep-link                                         |
| input                    | jsonb                                 | compact summary                                                                 |
| output                   | jsonb                                 | compact summary                                                                 |
| tokens                   | int                                   | default 0                                                                       |
| cost_usd                 | numeric(12,4)                         | default 0                                                                       |
| latency_ms               | int                                   | null until finish                                                               |
| error                    | jsonb                                 | null                                                                            |
| started_at / finished_at | timestamptz                           |                                                                                 |
| created_at / updated_at  | timestamptz                           |                                                                                 |

**Logical identity:** `UNIQUE (run_id, node_id, attempt)` — one projection row per node attempt.

**Mutability model:** `run_steps` are **mutable-until-terminal** projections written by the API from **durable runtime events** (via `event_inbox`). Rows in non-terminal statuses (`pending`, `running`, `awaiting_approval`) may be **updated** in place as events arrive; terminal statuses (`succeeded`, `failed`, `skipped`, `canceled`) are **immutable** (enforced in service layer + subscriber guards). The runtime's execution truth remains the `langgraph` checkpoint (§11). Full raw payloads live in Phoenix traces, linked by `runs.trace_id` / `run_steps.span_id`.

**Composite FK for approvals:** `approval_requests` references `(run_step_id, run_id)` matching `run_steps(id, run_id)` (§10.3).

### 5.12 approval_requests (HITL)

| Column                    | Type                 | Notes                                  |
| ------------------------- | -------------------- | -------------------------------------- |
| id                        | uuid PK              | app-generated v7                       |
| run_id                    | uuid FK → runs       | ON DELETE CASCADE                      |
| run_step_id               | uuid FK → run_steps  |                                        |
| status                    | enum approval_status | pending / approved / rejected / edited |
| payload                   | jsonb                | what the reviewer sees                 |
| edited_payload            | jsonb                | null; reviewer edits                   |
| decision_comment          | text                 | null                                   |
| decided_by                | varchar              | null in MVP                            |
| requested_at / decided_at | timestamptz          | decided_at null until actioned         |
| created_at / updated_at   | timestamptz          |                                        |

**Composite FK:** `(run_step_id, run_id) REFERENCES run_steps(id, run_id)` — step must belong to run.

**One pending approval per step:** partial unique index `UNIQUE (run_step_id) WHERE status = 'pending'`.

### 5.13 templates (seeded via DML)

| Column                               | Type        | Notes                                                          |
| ------------------------------------ | ----------- | -------------------------------------------------------------- |
| id                                   | uuid PK     | app-generated v7                                               |
| name                                 | varchar     | unique among active templates                                  |
| description                          | text        |                                                                |
| category                             | varchar     | e.g. "Software Development"                                    |
| bundle                               | jsonb       | `{ agents:[...], workflow: graph_spec, tools:[...] }`          |
| is_seed                              | boolean     | true for SDLC                                                  |
| created_at / updated_at / deleted_at | timestamptz | soft delete on user clones; seed row uses `deleted_at IS NULL` |

**Partial unique index:** `UNIQUE (name) WHERE deleted_at IS NULL AND is_seed = false` plus a separate unique constraint on seed name for the single SDLC row.

Instantiating a template is a transaction that creates `agents` (+versions), a `workflow` (+version), and optionally a `team` from `bundle` — **clone on demand** only (DQ3).

### 5.14 secrets [SEAM — metadata only, no plaintext]

| Column                  | Type                 | Notes                                              |
| ----------------------- | -------------------- | -------------------------------------------------- |
| id                      | uuid PK              | app-generated v7                                   |
| workspace_id            | uuid FK → workspaces |                                                    |
| name                    | varchar              | unique per (workspace_id, name)                    |
| provider                | enum secret_provider | openai / anthropic / ollama / generic              |
| reference               | varchar              | env var / vault alias — **never the secret value** |
| created_at / updated_at | timestamptz          |                                                    |

**Unique:** `(workspace_id, name)`.

MVP reads provider keys from env; this table is a seam for a future secrets manager (NFR-SE-1).

### 5.15 job_outbox (DB/Redis atomicity)

Transactional outbox written in the **same DB transaction** as the run mutation that enqueues work (initial start, resume, cancel). A dispatcher process reads pending rows and publishes to Redis Streams, then marks `published`. **Multiple outbox rows per run** are expected — one per `(run_id, dedup_key)` for distinct job intents (start, resume, cancel).

**No lease columns:** worker leases live in **Redis**; the reconciler checks Redis lease state — not persisted in Postgres.

| Column                  | Type               | Notes                                                                      |
| ----------------------- | ------------------ | -------------------------------------------------------------------------- |
| id                      | uuid PK            | app-generated v7; serialized as wire `jobId` in APIs/logs                  |
| run_id                  | uuid FK → runs     | ON DELETE CASCADE                                                          |
| job_type                | enum job_type      | start / resume / cancel                                                    |
| dedup_key               | varchar            | stable per intent within a run (e.g. `start`, `resume`, `cancel`)          |
| payload                 | jsonb              | dispatch envelope (run id, resolved_spec ref, trace_id, job-specific args) |
| payload_hash            | varchar            | hash of canonical payload for integrity / change detection                 |
| status                  | enum outbox_status | pending / published / failed                                               |
| publish_attempts        | int                | default 0                                                                  |
| available_at            | timestamptz        | default now(); dispatcher skips until this time (backoff)                  |
| published_at            | timestamptz        | null until published                                                       |
| last_error              | text               | null                                                                       |
| created_at / updated_at | timestamptz        |                                                                            |

**Unique:** `(run_id, dedup_key)` — **not** unique on `run_id` alone. Re-enqueueing the same intent replaces or no-ops via upsert on `(run_id, dedup_key)`.

### 5.16 event_inbox (durable ingress)

Append-only ingress for runtime events before projection. Enables exactly-once application to `run_steps` / `runs`. Events on the wire carry monotonic field **`sequence`**; the API persists it as **`sequence_no`** without renumbering (**runtime owns assignment**).

| Column      | Type           | Notes                                                                                                            |
| ----------- | -------------- | ---------------------------------------------------------------------------------------------------------------- |
| id          | uuid PK        | runtime-generated UUIDv7 from wire `eventId`; idempotency key                                                    |
| run_id      | uuid FK → runs | ON DELETE CASCADE                                                                                                |
| sequence_no | bigint         | maps from wire field **`sequence`**; unique per run; monotonic, gap-free; **assigned by runtime** before publish |
| event_type  | varchar        | e.g. `step.started`, `step.finished`, `run.failed`                                                               |
| payload     | jsonb          | event body                                                                                                       |
| received_at | timestamptz    | default now()                                                                                                    |

**Unique:** `(run_id, sequence_no)` and `(run_id, id)` (event id scoped to run).

**Check:** `sequence_no > 0`.

### 5.17 processed_events (exactly-once projection ledger)

Records which inbox events have been applied to projections. Prevents double-processing on consumer retry.

| Column         | Type                  | Notes                                 |
| -------------- | --------------------- | ------------------------------------- |
| id             | uuid PK               | app-generated v7                      |
| event_inbox_id | uuid FK → event_inbox | ON DELETE CASCADE                     |
| run_id         | uuid FK → runs        | denorm for partition-friendly queries |
| processed_at   | timestamptz           | default now()                         |

**Unique:** `(event_inbox_id)` — each inbox event processed at most once.

**Consistency with runs.event_sequence:** after successful projection, `runs.event_sequence` is set to `GREATEST(event_sequence, sequence_no)` in the same transaction as `processed_events` insert and step/run updates.

## 6. Enumerations (no magic strings)

- `model_provider`: openai, anthropic, ollama, **fake** (test-only — stored in DB for integration tests; production API **omits from list endpoints** and **rejects on create/update** unless an explicit test flag is enabled).
- `job_type`: start, resume, cancel.
- `memory_type`: none, session. [SEAM: vector, shared, org]
- `tool_kind`: builtin, http. [SEAM: mcp]
- `secret_provider`: openai, anthropic, ollama, generic.
- `node_type`: trigger, agent, team, decision, loop, parallel, human_approval, tool.
- `run_status`: queued, running, awaiting_approval, completed, failed, canceled, halted_budget.
- `step_status`: pending, running, succeeded, failed, skipped, awaiting_approval, canceled.
- `approval_status`: pending, approved, rejected, edited.
- `trigger_type`: manual, api. [SEAM: schedule, event]
- `outbox_status`: pending, published, failed.

Terminal sets (application enforced): `run_status` terminal = completed, failed, canceled, halted_budget; `step_status` terminal = succeeded, failed, skipped, canceled.

## 7. Versioning & Reproducibility

- **Agents & Workflows are versioned**: `*_versions` rows are immutable; the parent holds a nullable `current_version_id` pointer updated in **phase 2** of the create-version transaction (§8).
- **Teams are non-versioned** (§5.6): roster changes do not create team versions; run reproducibility comes from `runs.resolved_spec` team roster snapshot.
- **Runs snapshot reality**: at run start the control plane writes:
  - `runs.resolved_spec` — compiled graph-spec plus **exact agent versions** resolved (any node referencing an agent's "current" is frozen to a concrete version id and payload hash), plus a **team roster snapshot**: for each team node, `{ team_id, name, members: [{ agent_id, agent_version_id, role_in_team, position }] }` with all `agent_version_id` values pinned (never "current" at rest in the snapshot).
  - `runs.guardrails_snapshot` — effective caps (max tokens, max steps, budget USD, timeout) after merging workflow-level and workspace-level policy.
- **Editing** creates a new version (never mutates an existing one), satisfying FR-AD-6 / FR-WD-5 and immutability.

```mermaid
flowchart LR
  edit["Edit agent/workflow"] --> newv["Create new *_version (immutable)"]
  newv --> ptr["Subscriber phase 2: current_version_id + version_count"]
  run["Start run"] --> snap["Freeze resolved_spec + guardrails_snapshot"]
```

## 8. Two-Phase Version Create (implementation-safe)

Creating the first (or subsequent) version must not violate FK cycles between parent and child:

1. **Phase 1 (same transaction):** insert parent row if new (`current_version_id = NULL`); insert `*_versions` row with app-generated UUIDv7.
2. **Phase 2 (same transaction):** update parent `current_version_id` and increment `version_count` via **AgentVersionSubscriber** / **WorkflowVersionSubscriber** using `event.manager` — not a separate autocommit call.

First version: parent may be inserted with `current_version_id NULL` temporarily within the transaction; committed state always has non-null `current_version_id` when `version_count >= 1`. Application validation rejects reads that expect a current version when `version_count = 0`.

```sql
-- Illustrative transaction shape (IDs from application UUIDv7 generator)
BEGIN;
  INSERT INTO app.agents (id, workspace_id, name, current_version_id, version_count)
    VALUES (:agent_id, :ws_id, :name, NULL, 0);
  INSERT INTO app.agent_versions (id, agent_id, version_number, ...)
    VALUES (:version_id, :agent_id, 1, ...);
  UPDATE app.agents SET current_version_id = :version_id, version_count = 1
    WHERE id = :agent_id;
COMMIT;
-- Subscriber may perform the UPDATE, but it must use the same EntityManager/transaction.
```

## 9. Denormalized Fields & Subscribers (race-safe)

| Field                                                 | Subscriber (owning module)          | Trigger                                      | Recomputation strategy                                             |
| ----------------------------------------------------- | ----------------------------------- | -------------------------------------------- | ------------------------------------------------------------------ |
| agents.version_count, agents.current_version_id       | AgentVersionSubscriber              | after agent_versions insert                  | set pointer to new row; count = `COUNT(*)` or increment under lock |
| workflows.version_count, workflows.current_version_id | WorkflowVersionSubscriber           | after workflow_versions insert               | same                                                               |
| workflows.run_count                                   | RunSubscriber (RunsModule)          | after runs insert                            | `COUNT(*)` recompute or guarded increment                          |
| runs.total_tokens, runs.total_cost_usd                | RunStepSubscriber                   | after run_steps insert/update (non-terminal) | aggregate `SUM` from steps for run_id                              |
| runs.duration_ms, runs.updated_at                     | RunSubscriber                       | on run terminal status transition            | set from timestamps                                                |
| runs.event_sequence                                   | EventProjectionService (RunsModule) | after processed_events insert                | `GREATEST(current, sequence_no)`                                   |

**Race-safe rules:**

1. Subscribers use **`event.manager`** (transaction-scoped `EntityManager`) only — never the default singleton repository.
2. For counters subject to concurrent writers (`run_count`, aggregates), acquire a **transaction-scoped advisory lock** before recompute: `pg_advisory_xact_lock(hashtext('runs:' || run_id))` (or `workflows:` / `agents:` prefix as appropriate). Prefer **recompute from source rows** (`COUNT`/`SUM`) over blind `+ 1` when feasible.
3. **No manual count updates in services** — all denormalization flows through subscribers or dedicated projection services in RunsModule.
4. **No cross-module repository injection** — subscribers never `@InjectRepository` entities from another module. `RunSubscriber` updates `workflows.run_count` via **`event.manager.query()`** (parameterized SQL) or **`event.manager.increment()`** against entity metadata obtained from `event.manager.connection.getMetadata('Workflow')` — without importing `WorkflowsModule` or `WorkflowsService`. WorkflowsModule remains the sole owner of workflow repositories.

## 10. Referential Integrity & Constraints

### 10.1 Composite parent/version FKs (agents, workflows, team_members)

```sql
-- Enabling composite FKs
ALTER TABLE app.agent_versions
  ADD CONSTRAINT agent_versions_id_agent_unique UNIQUE (id, agent_id);

ALTER TABLE app.agents
  ADD CONSTRAINT agents_current_version_fk
  FOREIGN KEY (current_version_id, id)
  REFERENCES app.agent_versions (id, agent_id)
  DEFERRABLE INITIALLY DEFERRED;

ALTER TABLE app.team_members
  ADD CONSTRAINT team_members_agent_version_fk
  FOREIGN KEY (agent_version_id, agent_id)
  REFERENCES app.agent_versions (id, agent_id);
```

(Symmetric pattern for `workflows` / `workflow_versions`.)

`DEFERRABLE INITIALLY DEFERRED` allows phase-1 inserts within a single transaction before phase-2 pointer update.

### 10.2 Run workspace/workflow/version consistency

Two composite FKs on `runs` prevent cross-workflow version pinning and workspace mismatch:

```sql
ALTER TABLE app.workflow_versions
  ADD CONSTRAINT workflow_versions_id_workflow_unique UNIQUE (id, workflow_id);

ALTER TABLE app.runs
  ADD CONSTRAINT runs_wf_version_fk
  FOREIGN KEY (workflow_version_id, workflow_id)
  REFERENCES app.workflow_versions (id, workflow_id);

ALTER TABLE app.runs
  ADD CONSTRAINT runs_wf_workspace_fk
  FOREIGN KEY (workflow_id, workspace_id)
  REFERENCES app.workflows (id, workspace_id);
```

Together: `workflow_version_id` must belong to `workflow_id`, and `workflow_id` must belong to `runs.workspace_id`.

### 10.3 Approval and step/run composite FKs

```sql
ALTER TABLE app.run_steps
  ADD CONSTRAINT run_steps_id_run_unique UNIQUE (id, run_id);

ALTER TABLE app.approval_requests
  ADD CONSTRAINT approval_requests_step_run_fk
  FOREIGN KEY (run_step_id, run_id)
  REFERENCES app.run_steps (id, run_id);
```

### 10.4 General rules

- FKs with `ON DELETE RESTRICT` for versioned parents; `ON DELETE CASCADE` for `run_steps`, `approval_requests`, `job_outbox`, `event_inbox`, `processed_events` under a run.
- Partial uniques for soft-deleted names (§5.2, §5.6, §5.8, §5.13).
- Check constraints back every enum; `temperature` in [0,2]; non-negative counters/costs; `event_sequence >= 0`.

## 11. Runtime Checkpoint Schema (`langgraph`)

Managed by **LangGraph PostgresSaver** (`checkpoints`, `checkpoint_blobs`, `checkpoint_writes`,
`checkpoint_migrations`). Keyed by `thread_id` = our `runs.id`. The API treats these as opaque; only the runtime
reads/writes them. Resume/HITL work off these checkpoints (Doc 02 §9.4–9.5).

**Migration coordination:** `langgraph` DDL is applied by the runtime's PostgresSaver setup script or a dedicated runtime migration job — **not** in the same TypeORM migration chain as `app`. Version-pin checkpoint schema with the LangGraph library version. On upgrade, run runtime migrations before deploying API changes that depend on new checkpoint shapes.

## 12. Multi-Tenancy Seam

`workspace_id` on all top-level entities (single default workspace in MVP). Phase 2 adds auth + workspace
scoping and (optionally) Postgres Row-Level Security. No schema migration needed to "turn on" — only enforcement.

## 13. Migrations & Seeding

| Track           | Contents                                             | Rules                                               |
| --------------- | ---------------------------------------------------- | --------------------------------------------------- |
| `app` DDL       | schemas, enums, tables, indexes, constraints         | idempotent `IF NOT EXISTS`; no seed data            |
| `app` DML       | default workspace, safe tools catalog, SDLC template | separate migration files; failure leaves DDL intact |
| `langgraph` DDL | checkpoint tables                                    | owned by runtime; coordinate release order with API |

**Seed scope (DML only):**

1. One default `workspaces` row.
2. Safe builtin `tools` catalog entries (no arbitrary HTTP endpoints baked in).
3. One SDLC `templates` row (`is_seed = true`).
4. **No auto-instantiation on boot** — template clone creates concrete agents/workflow/team on demand (DQ3).

Never mix DDL+DML in one migration file.

## 14. Sample DDL (illustrative)

IDs are **application-assigned UUIDv7** — no implicit DB default.

```sql
CREATE SCHEMA IF NOT EXISTS app;

CREATE TYPE app.run_status AS ENUM
  ('queued','running','awaiting_approval','completed','failed','canceled','halted_budget');

CREATE TYPE app.model_provider AS ENUM
  ('openai','anthropic','ollama','fake');

CREATE TYPE app.job_type AS ENUM
  ('start','resume','cancel');

CREATE TYPE app.outbox_status AS ENUM
  ('pending','published','failed');

CREATE TABLE app.workspaces (
  id uuid PRIMARY KEY,
  name varchar NOT NULL UNIQUE,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE app.agents (
  id uuid PRIMARY KEY,
  workspace_id uuid NOT NULL REFERENCES app.workspaces(id),
  name varchar NOT NULL,
  description text,
  current_version_id uuid,  -- FK added after agent_versions exists; nullable for 2-phase insert
  version_count int NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  deleted_at timestamptz
);
CREATE UNIQUE INDEX agents_workspace_name_active_idx
  ON app.agents (workspace_id, name) WHERE deleted_at IS NULL;

CREATE TABLE app.runs (
  id uuid PRIMARY KEY,
  workspace_id uuid NOT NULL REFERENCES app.workspaces(id),
  workflow_id uuid NOT NULL,
  workflow_version_id uuid NOT NULL,
  status app.run_status NOT NULL DEFAULT 'queued',
  trigger_type app.trigger_type NOT NULL DEFAULT 'manual',
  inputs jsonb NOT NULL DEFAULT '{}'::jsonb,
  resolved_spec jsonb NOT NULL,
  guardrails_snapshot jsonb NOT NULL DEFAULT '{}'::jsonb,
  trace_id varchar,
  event_sequence bigint NOT NULL DEFAULT 0,
  idempotency_key varchar,
  total_tokens int NOT NULL DEFAULT 0,
  total_cost_usd numeric(12,4) NOT NULL DEFAULT 0,
  duration_ms int,
  error jsonb,
  started_at timestamptz,
  finished_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT runs_event_sequence_nonneg CHECK (event_sequence >= 0)
);
CREATE UNIQUE INDEX runs_workspace_idempotency_idx
  ON app.runs (workspace_id, idempotency_key) WHERE idempotency_key IS NOT NULL;
CREATE INDEX runs_workspace_status_created_idx
  ON app.runs (workspace_id, status, created_at DESC);
CREATE INDEX runs_workflow_created_idx
  ON app.runs (workflow_id, created_at DESC);

CREATE TABLE app.run_steps (
  id uuid PRIMARY KEY,
  run_id uuid NOT NULL REFERENCES app.runs(id) ON DELETE CASCADE,
  node_id varchar NOT NULL,
  node_type app.node_type NOT NULL,
  name varchar NOT NULL,
  status app.step_status NOT NULL DEFAULT 'pending',
  attempt int NOT NULL DEFAULT 1,
  parent_step_id uuid REFERENCES app.run_steps(id),
  span_id varchar,
  input jsonb NOT NULL DEFAULT '{}'::jsonb,
  output jsonb NOT NULL DEFAULT '{}'::jsonb,
  tokens int NOT NULL DEFAULT 0,
  cost_usd numeric(12,4) NOT NULL DEFAULT 0,
  latency_ms int,
  error jsonb,
  started_at timestamptz,
  finished_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT run_steps_logical_identity UNIQUE (run_id, node_id, attempt),
  CONSTRAINT run_steps_id_run_unique UNIQUE (id, run_id)
);
CREATE INDEX run_steps_run_status_idx ON app.run_steps (run_id, status);
CREATE INDEX run_steps_run_started_idx ON app.run_steps (run_id, started_at);

CREATE TABLE app.job_outbox (
  id uuid PRIMARY KEY,
  run_id uuid NOT NULL REFERENCES app.runs(id) ON DELETE CASCADE,
  job_type app.job_type NOT NULL,
  dedup_key varchar NOT NULL,
  payload jsonb NOT NULL,
  payload_hash varchar NOT NULL,
  status app.outbox_status NOT NULL DEFAULT 'pending',
  publish_attempts int NOT NULL DEFAULT 0,
  available_at timestamptz NOT NULL DEFAULT now(),
  published_at timestamptz,
  last_error text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT job_outbox_run_dedup_unique UNIQUE (run_id, dedup_key)
);
CREATE INDEX job_outbox_pending_available_idx
  ON app.job_outbox (status, available_at) WHERE status = 'pending';

CREATE TABLE app.event_inbox (
  id uuid PRIMARY KEY,
  run_id uuid NOT NULL REFERENCES app.runs(id) ON DELETE CASCADE,
  sequence_no bigint NOT NULL,
  event_type varchar NOT NULL,
  payload jsonb NOT NULL,
  received_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT event_inbox_run_sequence_unique UNIQUE (run_id, sequence_no),
  CONSTRAINT event_inbox_run_id_unique UNIQUE (run_id, id),
  CONSTRAINT event_inbox_sequence_positive CHECK (sequence_no > 0)
);
CREATE INDEX event_inbox_run_sequence_idx ON app.event_inbox (run_id, sequence_no);
```

> **Note:** `model_provider.fake` exists in the enum for test environments only; production API validation excludes it unless a test flag is set. Worker leases are **not** stored in `job_outbox` — they live in Redis and are checked by the reconciler.

## 15. Indexing, Partitioning & Performance

Indexes align to **actual query patterns**:

| Pattern                                   | Index                                                                              |
| ----------------------------------------- | ---------------------------------------------------------------------------------- |
| List runs for workspace by status/recency | `(workspace_id, status, created_at DESC)`                                          |
| List runs for workflow                    | `(workflow_id, created_at DESC)`                                                   |
| Idempotent run create                     | partial unique `(workspace_id, idempotency_key) WHERE idempotency_key IS NOT NULL` |
| Run step timeline                         | `(run_id, started_at)`                                                             |
| Run step status board                     | `(run_id, status)`                                                                 |
| HITL pending inbox                        | partial `(status) WHERE status = 'pending'` on `approval_requests`                 |
| One pending approval per step             | partial unique `(run_step_id) WHERE status = 'pending'`                            |
| Outbox dispatch sweep                     | `(status, available_at) WHERE status = 'pending'` on `job_outbox`                  |
| Outbox dedup / per-run jobs               | unique `(run_id, dedup_key)` on `job_outbox`                                       |
| Event replay / gap detect                 | `(run_id, sequence_no)` on `event_inbox`                                           |
| Soft-delete name lookups                  | partial uniques on agents/workflows/teams/templates                                |
| Team membership lookup                    | `(team_id, position)` on `team_members`                                            |
| Agent version history                     | `(agent_id, version_number DESC)`                                                  |
| Workflow version history                  | `(workflow_id, version_number DESC)`                                               |

**[SEAM] Partitioning:** range-partition `runs`, `run_steps`, and `event_inbox` by `created_at` / `received_at` (monthly) at scale; connection pooling via **PgBouncer**.

**Perf note:** if `run_steps` volume is very high, switch its PK to `bigint identity` (sequential, smaller index) — logical identity remains `(run_id, node_id, attempt)`.

JSONB GIN indexes only if we later query inside `graph_spec` / `inputs` (not needed in MVP).

## 16. Event Ingestion & Projection Flow

```mermaid
sequenceDiagram
  participant RT as Runtime
  participant Redis as Redis
  participant API as Control Plane
  participant DB as Postgres app schema

  RT->>Redis: publish run/step event (wire field sequence)
  Redis->>API: deliver event
  API->>DB: BEGIN
  API->>DB: INSERT event_inbox (id, run_id, sequence_no ← sequence)
  API->>DB: INSERT processed_events (if new)
  API->>DB: UPSERT run_steps projection
  API->>DB: UPDATE runs.event_sequence
  API->>DB: COMMIT (advisory lock per run_id)
  API->>Redis: WS notify
```

Duplicate delivery: `(run_id, sequence_no)` unique on inbox; `processed_events.event_inbox_id` unique prevents double projection. Out-of-order: reject if `sequence_no <= runs.event_sequence` unless explicitly defined as replay-safe. **Sequence ownership:** runtime assigns monotonic `sequence` on the wire; API persists it as `sequence_no` without renumbering.

## 17. Data Lifecycle & Retention

| Data                                          | Policy                                                                                                                |
| --------------------------------------------- | --------------------------------------------------------------------------------------------------------------------- |
| runs, run_steps (terminal), approval_requests | Retained as audit history; no hard delete in MVP                                                                      |
| run_steps (non-terminal)                      | Mutable until terminal; then immutable                                                                                |
| event_inbox, processed_events                 | Retained with run; optional archival [SEAM] after N days post-completion                                              |
| job_outbox                                    | Delete or archive `published` rows older than 7 days [SEAM configurable]; multiple rows per run (start/resume/cancel) |
| Checkpoints (`langgraph`)                     | Kept indefinitely (configurable); pruning/partitioning is [SEAM]                                                      |
| Soft-deleted agents/workflows/teams/templates | Retained for referential integrity; excluded from active partial uniques                                              |
| Soft-deleted templates (`deleted_at`)         | Hidden from catalog; seed SDLC row never soft-deleted                                                                 |

## 18. Resolved Decisions (final)

- DQ1 → **UUIDv7 everywhere**, app-generated; `run_steps` may move to `bigint` only if volume demands. No Postgres `uuidv7()` default without explicit extension migration.
- DQ2 → **Compact step summaries in Postgres; full raw model IO in Phoenix** traces via `trace_id` / `span_id`.
- DQ3 → **Keep the SDLC template; clone on demand** (no auto-instantiation on boot).
- DQ4 → **Transactional outbox + event inbox/processed_events** for DB/Redis atomicity and exactly-once projections; outbox supports **multiple jobs per run** via `(run_id, dedup_key)`.
- DQ5 → **Nullable `current_version_id` with two-phase transactional insert**; deferrable composite FKs.
- DQ6 → **Partial unique indexes** for soft-deleted entity names; workspace-scoped idempotency.
- DQ7 → **`run_steps` are mutable-until-terminal projections**; LangGraph checkpoints remain execution truth.
- DQ8 → **LangGraph migrations coordinated separately** from TypeORM `app` migrations.
- DQ9 → **`job_outbox` allows multiple jobs per run** (start/resume/cancel); unique on `(run_id, dedup_key)`, not `run_id`. Worker leases in Redis only — no lease columns in Postgres.
- DQ10 → **Event wire field `sequence`; DB column `sequence_no`**; runtime owns assignment. Event types use `step.finished`, not `step.completed`.
- DQ11 → **`model_provider.fake`** is test-only; production API hides/disallows unless test flag. **Teams remain non-versioned** (§5.6).

Doc 3 approved (v1.1). Proceeding to Doc 4 (API & Integration Design).
