# AIOS — Design Doc 2: System Architecture (High-Level Design)

| Field     | Value                                                     |
| --------- | --------------------------------------------------------- |
| Document  | 02 — System Architecture (HLD)                            |
| Project   | AI Agent Operating System (AIOS)                          |
| Status    | v1.1 (Approved)                                           |
| Depth     | Formal / thorough (C4 + sequence diagrams)                |
| Traces to | [01 — Requirements & Scope](01-requirements-and-scope.md) |
| Next doc  | 03 — Database Design                                      |

> `[SEAM]` = designed-in extension point for a deferred capability.

---

## 0. Locked Decisions (this doc)

| Area                | Decision                                                                                                                                    |
| ------------------- | ------------------------------------------------------------------------------------------------------------------------------------------- |
| Topology            | **T1** — Next.js (TS) frontend + **NestJS (TS) API** + **Python runtime** (3 services)                                                      |
| Runtime engine      | Python + **LangGraph** behind an `OrchestrationEngine` adapter                                                                              |
| Runtime worker      | **Custom asyncio worker** (Redis Streams consumer loop; not Celery/RQ)                                                                      |
| Relational store    | **PostgreSQL** — `app` schema (API domain) + `langgraph` schema (checkpoints)                                                               |
| Job queue           | **Redis Streams** — `aios:run:jobs` (durable, at-least-once, acked)                                                                         |
| Runtime events      | **Redis Streams** — `aios:run:events` (durable; API persists projections)                                                                   |
| Low-latency control | **Redis pub/sub only** — `aios:run:control` (cancel/interrupt between steps)                                                                |
| Observability       | **Arize Phoenix** via **OpenTelemetry** (trace correlation end-to-end)                                                                      |
| Models              | Model router: OpenAI/Anthropic (hosted) + Ollama (local); **FakeModel** test-only (enabled only in test mode)                               |
| Frontend            | Next.js + React Flow + Zustand + Tailwind/shadcn                                                                                            |
| Deployment          | Docker Compose (localhost-safe, local-first); Helm/K8s is Phase-2 [SEAM]                                                                    |
| Authority split     | **Runtime never writes `app` schema** — checkpoints + versioned events only; **API idempotently persists projections** and pushes WebSocket |

---

## 1. Purpose & Scope

Architecture for a **generic, visual-first** platform to build and run AI-agent workflows, with pluggable
engines, a model router, human-in-the-loop, and observability. Local-first via Docker Compose, but designed to
**scale horizontally** without re-architecture.

**MVP scope:** production-ready reliability patterns (outbox, inbox/dedup, leases, reconcilers, DLQ) with a
**tight service count** (web + API + one worker pool). Scalability seams remain explicit but deferred.

## 2. Architecture in Plain English (then the technical detail)

**The factory analogy.** Think of AIOS as a _factory that builds and runs teams of AI workers_:

- **The Designer (Next.js web app)** is the **drawing board**: you sketch the assembly line (a _workflow_) by dragging boxes and arrows, and you define each worker (an _agent_) — its job, its instructions, and which "brain" (LLM) it uses.
- **The Control Plane (NestJS API)** is the **factory office**: it files your blueprints (saves/versions agents and workflows), starts production runs, **records the official production log from durable event tapes**, and shows live status on your screen.
- **The Runtime (Python + LangGraph)** is the **factory floor**: it reads a blueprint and actually runs the workers step by step. It writes down its progress after every step (_checkpoints_ in `langgraph`), emits **versioned step events** onto a durable tape, and **never edits the office filing system directly**.
- **PostgreSQL** is the **filing cabinet**: `app` holds blueprints + run summaries; `langgraph` holds floor progress records (checkpoints).
- **Redis Streams** are the **conveyor belts + event tapes**: one stream hands runs to the floor; another carries step/status events back to the office (durable, replayable). **Pub/sub is only the emergency stop button** (cancel).
- **Phoenix** is the **monitoring room / CCTV**: every step's inputs, outputs, tokens, cost, and timing — correlated by `traceId`.
- **OpenAI/Anthropic/Ollama** are the **brains** the workers think with (cloud or local).
- **Human Approval** is the **supervisor sign-off station**: the line pauses, a person approves/edits via `POST /approvals/:id/decision`, and the line continues.

**One-sentence technical version:** a Next.js app edits a versioned _graph-spec_; a NestJS control plane
persists it, enqueues runs via a **transactional outbox**, and projects runtime events from a **deduplicating inbox**;
stateless Python asyncio workers compile the graph-spec into a LangGraph state machine, execute with
Postgres-backed checkpointing and human-in-the-loop interrupts, emit OpenTelemetry traces to Phoenix, and publish
versioned events to Redis Streams; the API persists projections and streams updates over WebSockets to the UI.

```mermaid
flowchart LR
  user["You (Builder)"] --> web["Designer (Next.js)"]
  web --> office["Office / Control Plane (NestJS)"]
  office -->|"outbox → job stream"| belt["Jobs (Redis Stream)"]
  belt --> floor["Factory Floor (asyncio worker + LangGraph)"]
  floor -->|"checkpoints"| lg[("langgraph schema")]
  floor -->|"versioned events"| tape["Events (Redis Stream)"]
  tape --> office
  office -->|"projections"| app[("app schema")]
  office -->|"live updates"| web
  floor --> cctv["Monitoring (Phoenix / OTel)"]
  floor --> brains["Brains (OpenAI / Anthropic / Ollama)"]
  office -.->|"cancel (pub/sub only)"| floor
```

## 3. Language & Framework Selection (feature-driven, recap)

Languages chosen by required capabilities, not convention:

- **Runtime = Python** (locked by features): LangGraph/CrewAI/Pydantic-AI are Python-first; JS ports lag 2–3 releases; local inference/embeddings have no real JS equivalent.
- **Frontend = TypeScript/Next.js** (locked): React Flow is the standard node-graph canvas; SSR/API routes optional.
- **API = TypeScript/NestJS** (chosen, T1): strong module boundaries + direct type-sharing of the graph-spec with the frontend; the runtime is reached over a versioned queue + event boundary (not shared DB writes). Backend guidelines (module boundaries, no cross-module repositories, subscriber-driven denormalized counters, enums over magic strings, explicit errors) apply directly.

## 4. Architectural Drivers (traced to requirements)

| Driver                         | Source       | Implication                                                 |
| ------------------------------ | ------------ | ----------------------------------------------------------- |
| Non-technical visual authoring | G1, NFR-IC-1 | SPA canvas; schema-driven forms; server-mirrored validation |
| Generic engine                 | G1, NG6      | One graph-spec, compiled generically                        |
| Pluggable orchestration        | G2, FR-OR-8  | Engine adapter; LangGraph first                             |
| Model-agnostic                 | G4           | Model router (hosted + local)                               |
| HITL                           | G5           | Interrupt + checkpoint pause/resume; idempotent decisions   |
| Observability                  | G6           | OTel → Phoenix; trace correlation                           |
| Reliability (priority)         | NFR-RE-*     | Checkpointing, outbox/inbox, leases, resume, fail loud      |
| Usability (priority)           | NFR-IC-*     | Realtime feedback, fast canvas                              |
| Scalability                    | NFR-FL-4, G9 | Stateless services + queue + externalized state             |

## 5. Principles

1. **One contract:** the versioned **graph-spec** is shared by frontend, API, and runtime.
2. **Stateless compute, externalized state:** API and runtime workers hold no in-memory run state across jobs → horizontal scale.
3. **Queue-decoupled execution:** the API never blocks on a run; workers consume from Redis Streams (backpressure-friendly).
4. **Separation of authority:** API owns `app` schema (domain + projections); runtime owns `langgraph` checkpoints and emits events — **runtime never writes `app` tables**.
5. **Durable everything that matters:** jobs and runtime events both use Redis Streams; pub/sub is reserved for low-latency cancel only.
6. **Idempotent boundaries:** run submission, event ingestion, HITL decisions, and external side effects each have explicit idempotency rules.
7. **Adapters at volatile boundaries:** engines, models, tools, telemetry, datastore.
8. **Fail loud:** explicit, surfaced errors; never swallow (NFR-RE-2).
9. **Honest replay:** checkpoint boundaries define what replay guarantees; do not claim mid-node external calls are magically safe.

## 6. C4 Level 1 — System Context

```mermaid
flowchart TB
  builder["P1 Builder"]
  reviewer["P2 Reviewer"]
  consumer["P8 Consumer"]
  aios["AIOS Platform"]
  hosted["Hosted LLMs"]
  local["Ollama"]
  phoenix["Phoenix (observability)"]
  mcp["MCP tools / external systems [SEAM]"]
  builder --> aios
  reviewer --> aios
  consumer --> aios
  aios -->|LLM| hosted
  aios -->|LLM| local
  aios -->|OTel| phoenix
  aios -.->|Phase 2| mcp
```

## 7. C4 Level 2 — Containers (T1)

```mermaid
flowchart LR
  subgraph client [Client]
    web["Web UI - Next.js + React Flow + Zustand"]
  end
  subgraph svc [Services]
    api["Control-Plane API - NestJS + TypeORM"]
    rt["Runtime Worker(s) - Python asyncio + LangGraph"]
  end
  subgraph infra [Backing services]
    pg[("PostgreSQL app + langgraph")]
    redis[("Redis Streams + pub/sub control")]
    ph["Phoenix"]
    ol["Ollama (optional)"]
  end
  web -->|REST + WebSocket| api
  api -->|"job outbox → XADD jobs"| redis
  redis -->|"consumer group"| rt
  rt -->|"XADD events (durable)"| redis
  redis -->|"event consumer group"| api
  api -.->|"PUBLISH cancel"| redis
  redis -.->|"SUBSCRIBE control"| rt
  api -->|"projections"| pg
  rt -->|"checkpoints only"| pg
  rt -->|OTel| ph
  rt -->|local| ol
  rt -->|hosted| ext["OpenAI / Anthropic"]
```

## 8. Component Responsibilities

### 8.1 Web UI (Next.js)

- **Workflow Designer:** React Flow canvas; controlled graph state in Zustand; schema-driven property panels; continuous validation.
- **Agent Designer:** role/goal/prompt/model/tools/memory/versioning forms.
- **Run Viewer:** timeline, per-step logs/tool calls/cost/latency/errors; graph status overlay; deep-link to Phoenix (via `traceId`).
- **HITL Inbox:** approve/reject/edit pending steps.
- **Realtime client:** WebSocket for live updates; reconcile from REST on reconnect.

### 8.2 Control-Plane API (NestJS modules)

- **AgentsModule / TeamsModule / WorkflowsModule / TemplatesModule:** CRUD + versioning (agents/workflows/templates); **TeamsModule** is CRUD only — teams are **not versioned**; cross-module access via services only (never another module's repository).
- **RunsModule:** validate workflow, **transactionally enqueue** run jobs via outbox (`start`/`resume`/`cancel`), track Run/RunStep summaries, expose queries; idempotent run submission.
- **JobOutboxPublisher:** reads unpublished `job_outbox` rows (multiple per run possible), `XADD`s to `aios:run:jobs`, marks published (at-least-once safe via **`dedupKey`** idempotency).
- **RunEventsConsumer:** Redis Streams consumer group on `aios:run:events`; **inbox dedup** → persist projections → WebSocket fan-out.
- **RunReconciler:** periodic sweep for stale `QUEUED` / `RUNNING` runs (missing lease heartbeat); re-enqueue or terminal-fail.
- **RealtimeGateway:** WebSocket; multi-instance fan-out via Redis Socket.IO adapter.
- **HitlModule:** approval requests/decisions at `POST /approvals/:id/decision`; idempotent; triggers resume via outbox.
- **SecretsModule:** inject provider creds; never plaintext in DB, never logged. [SEAM: vault/KMS]
- **Denormalized counters** (e.g., `workflow.runCount`) via **TypeORM subscribers**, not manual increments.

### 8.3 Runtime Worker (Python asyncio)

- **Queue consumer:** Redis Streams consumer group on `aios:run:jobs` (at-least-once, acked).
- **Per-run lease + heartbeat:** Redis key `aios:run:lease:{runId}` with TTL; extended each step; prevents
  concurrent execution of the same run.
- **Control subscriber:** Redis pub/sub on `aios:run:control` for low-latency cancel (checked between steps).
- **Graph-spec compiler:** validate + compile to executable graph (generic; no domain code).
- **Engine adapter (`OrchestrationEngine`):** LangGraph `StateGraph`; conditional/loop/parallel edges; `interrupt()` for Human Approval.
- **Model router:** OpenAI/Anthropic/Ollama per agent config; retry/timeout/backoff. **FakeModel** provider is test-only and enabled only in test mode (never in production compose).
- **Tool registry:** built-in tools; **[SEAM]** generic MCP client (Phase 2).
- **Checkpointer:** `PostgresSaver` in schema `langgraph` (resumable, multi-worker safe with pooling).
- **Event emitter:** `INCR aios:run:seq:{runId}` → assign monotonic `sequence` → versioned envelope →
  `XADD aios:run:events` (never writes `app` schema).
- **Telemetry:** OTel spans → Phoenix; `traceId` propagated from API through job payload and `RunState.meta`.

## 9. Key Mechanisms

### 9.1 Graph-Spec Contract

Versioned JSON: `nodes[]` (id, type, position, `properties`), `edges[]` (source, target, sourceHandle,
condition), `meta` (version, schemaVersion). Node types declare config schemas → UI forms + validation, API
validation, runtime compilation. Shared TS types (frontend↔API); mirrored/validated in the Python runtime
(Pydantic) with a JSON Schema as the cross-language source of truth (details in Doc 04).

**Run snapshot at start:** API resolves `agentRef.version="current"` → concrete `agentVersionId`, snapshots
current team rosters (teams are not versioned) with pinned member agent versions, and attaches `resolvedSpec` on the run row before enqueue (reproducibility).

**Template seeding:** bundled templates (e.g., SDLC) ship as read-only catalog rows; **`POST /templates/:id/instantiate` clones on demand** into concrete agents + workflow — no auto-seed mutation on API boot beyond idempotent DML migrations.

### 9.2 RunState Schema (standardized)

LangGraph state uses three top-level channels. **Cross-language contract fields are camelCase** (JSON Schema source of truth; mirrored in TS types and Pydantic).

| Channel | Purpose                                                                              |
| ------- | ------------------------------------------------------------------------------------ |
| `input` | Trigger/consumer inputs (validated against `inputSchema`)                            |
| `nodes` | Per-node outputs keyed by `outputKey` (merge reducer for parallel joins)             |
| `meta`  | Run metadata, guardrails, and **run-scoped session memory** (see exact fields below) |

**`meta` exact fields (MVP):**

| Field               | Type                            | Purpose                                                                                             |
| ------------------- | ------------------------------- | --------------------------------------------------------------------------------------------------- |
| `runId`             | string                          | Run identifier (matches `app.runs.id`)                                                              |
| `workflowVersionId` | string                          | Pinned workflow version executed                                                                    |
| `schemaVersion`     | string                          | RunState / graph-spec schema version                                                                |
| `startedAt`         | ISO8601                         | Run start timestamp                                                                                 |
| `steps`             | number                          | Completed step counter                                                                              |
| `tokens`            | `{ prompt, completion, total }` | Cumulative token usage                                                                              |
| `costUsd`           | number                          | Cumulative estimated cost (USD)                                                                     |
| `traceId`           | string                          | OTel trace correlation id (from API at run creation)                                                |
| `loopCounters`      | object                          | Per-loop iteration counters (keyed by loop node id)                                                 |
| `sessionMemory`     | object                          | Run-scoped memory keyed by **`nodeId/outputKey`**; checkpointed only here — not global agent memory |

Run-scoped session memory lives **only** in `meta.sessionMemory`, checkpointed with each node — survives pause/resume and crash recovery within the same run; cleared when the run completes.

### 9.3 Structured Condition AST

Decision edges evaluate a **deterministic structured condition AST** (not arbitrary code). Each node is exactly one of:

- **Leaf:** `{ "field": string, "op": string, "value"?: any }`
- **All (AND):** `{ "all": [ Condition, ... ] }`
- **Any (OR):** `{ "any": [ Condition, ... ] }`

There is **no** `{ "op", "args" }` group form.

```json
{
  "all": [
    { "field": "nodes.qa.status", "op": "eq", "value": "pass" },
    { "field": "meta.steps", "op": "lt", "value": 50 }
  ]
}
```

Supported leaf ops: `eq`, `ne`, `gt`, `gte`, `lt`, `lte`, `contains`, `exists`, `in`.
Evaluated against resolved `RunState`; first matching handle wins, else `default`. CEL/advanced expression mode is Phase-2 [SEAM].

### 9.4 Parallel Branches & Join

Parallel nodes fan out to branch subgraphs. Each parallel node declares:

- `branches[]` — `{ id, label }` per branch (stable branch identity for UI + routing)
- `joinNodeId` — **explicit** join target (required; no implicit join)
- `joinPolicy: all` — **MVP only** supported join policy
- `failurePolicy: fail_fast` — **MVP only** supported failure policy (locked default)

**Graph wiring:** outgoing edges from the parallel node use `sourceHandle = branch.id` to select each branch's entry node(s). All branches must converge at `joinNodeId`.

The join node waits until all branches reach it (`joinPolicy: all`), merges branch partials into `nodes` (distinct `outputKey` per branch; collisions are a validation error), then continues. On branch failure, `fail_fast` cancels siblings and fails the run.

### 9.5 Team Roster / Version Snapshots

**Teams are not versioned** — only agents and workflows carry version ids. At run start the API embeds in `resolvedSpec`:

- Each referenced agent's **pinned `agentVersionId`** and config snapshot
- Each referenced team's **current roster snapshot** (ordered members with pinned `agentVersionId` per member — no `teamVersionId`)

Runtime executes from the snapshot — later edits to agents or team rosters do not affect in-flight runs.

### 9.6 Engine Adapter

```
OrchestrationEngine: compile(spec)->plan; start(plan,input,runId); resume(runId,decision); cancel(runId)
LangGraphEngine (MVP)   |   CrewAIEngine / MAFEngine (Phase 2 [SEAM])
```

### 9.7 Execution Dispatch (transactional outbox)

1. API `BEGIN` → insert `runs(status=QUEUED)` + `job_outbox` row(s) → `COMMIT`.
2. **JobOutboxPublisher** (in-process or lightweight poller) `XADD`s each unpublished row to `aios:run:jobs`, marks outbox `published`.

**`job_outbox` shape (MVP):** multiple rows per run are normal — e.g. `start`, `resume`, `cancel` each enqueue a distinct outbox record. Each row carries a **unique `dedupKey`** (idempotent publish + worker dedup); this is **not** one row per run.

3. Worker claims via consumer group (`runtime-workers`); duplicate publishes are harmless (worker idempotency via run state guards + `dedupKey`).

This guarantees no orphaned `QUEUED` runs without a corresponding start job when the start transaction commits.

### 9.8 Event Envelope, Inbox & Consistency

Every runtime event carries a versioned envelope:

```json
{
  "eventId": "019bbf7a-5c01-7d63-9ab7-a7fa83d4a992",
  "runId": "r_...",
  "sequence": 42,
  "type": "step.finished",
  "traceId": "tr_...",
  "emittedAt": "...",
  "data": {}
}
```

- **`sequence`** is monotonic per run — **assigned by the runtime only**, via `INCR` on Redis key
  `aios:run:seq:{runId}` immediately before `XADD`. The API **validates, deduplicates, and orders** by
  `(runId, sequence)`; it **never assigns** `sequence`.
- API **RunEventsConsumer** inserts into `event_inbox(run_id, event_id)` / checks `(run_id, sequence)` before applying projections.
- Duplicates are acked and skipped (at-least-once delivery safe).
- Gap detection (`sequence` jump) triggers reconcile: refetch run state / alert; WS clients reconcile via REST.
- After projection commit, API emits matching WebSocket event (DB is source of truth; WS is fast path).

### 9.9 Per-Run Lease, Heartbeat & Reconciler

- Worker sets `aios:run:lease:{runId}` = `{workerId, startedAt}` with TTL (e.g., 60s) when claiming a job.
- Heartbeat extends TTL after each completed node + checkpoint.
- **RunReconciler** (API cron):
  - **`QUEUED` stale:** outbox published but no `RUNNING` within threshold → re-enqueue or fail.
  - **`RUNNING` stale:** no lease heartbeat within threshold → assume worker crash; re-enqueue resume-from-checkpoint job (lease expired) or mark `failed` after N attempts.
- Prevents ghost runs and double-execution (lease must be acquired before work starts).

### 9.10 Retry & Dead-Letter Queues

| Path           | Policy                                                                                                                       |
| -------------- | ---------------------------------------------------------------------------------------------------------------------------- |
| Job stream     | Unacked entries reclaimed via `XAUTOCLAIM`; after `MAX_DELIVERY` → `aios:run:jobs:dlq` + run marked `failed`                 |
| Event stream   | Processing failure retries with backoff; poison events → `aios:run:events:dlq` + alert (projection may lag until manual fix) |
| LLM/tool calls | Per-call exponential backoff + jitter; circuit breaker per provider (E4)                                                     |

### 9.11 Checkpoint Commit / Replay Boundaries

**What is guaranteed:**

- Checkpoints commit at **node boundaries** (after node handler returns, before next edge routing).
- On resume/replay, LangGraph restores `RunState` from `langgraph` checkpoint; **completed node outputs in `nodes` are reused** — LLM outputs stored in state are not re-invoked (E20).
- HITL `interrupt()` checkpoints before releasing the worker.

**What is NOT magically safe:**

- External side effects mid-node (HTTP POST, email send, DB write via tool) may execute more than once if the worker crashes **after** the side effect but **before** checkpoint commit.
- MVP rule: **side-effecting tools must accept an idempotency key** (derived from `runId + nodeId + attempt`) or be read-only; document in tool contract.
- Long-running agent ReAct loops checkpoint at the **agent node boundary**, not per internal LLM turn — a crash mid-loop may re-run the loop from the last node checkpoint (prior turns in state are preserved once the node completes).

### 9.12 Human-in-the-Loop (idempotent)

Human Approval → `interrupt()` → checkpoint in `langgraph` → emit `approval.requested` event → worker acks job and exits.
API projection sets run `AWAITING_APPROVAL` + creates `approval_requests` row.

Decision flow:

1. Reviewer → `POST /approvals/:id/decision {action, editedPayload?, comment?}`
2. API validates state; **idempotent** — duplicate decision returns `200` with same result (E14).
3. API records decision + enqueues **resume job** via outbox.
4. Worker resumes from checkpoint via `OrchestrationEngine.resume(runId, decision)`.

### 9.13 Observability & Trace Correlation

- API assigns `traceId` at run creation; passes through job payload, `RunState.meta.traceId`, and event envelope.
- Runtime attaches `traceId` to all OTel spans (run → step → model call → tool call).
- Phoenix UI links from Run Viewer step row → trace (via `traceId` on events / stored on `run_steps`).
- API persists lightweight step summaries for timeline queries; full IO in Phoenix.
- Exporter swappable → Langfuse/other [SEAM].

### 9.14 Realtime

Runtime → Redis Stream (`events`) → API consumer → persist projection → WebSocket → UI.
Multi-instance API uses Redis-backed Socket.IO adapter; clients auto-reconnect and reconcile from REST on connect (E19).

### 9.15 Secrets

Provider keys from env/secret config, injected at call time via `secretsRef` aliases; never in DB plaintext, never logged. [SEAM: vault/KMS]

## 10. Sequence Diagrams

### 10.1 Run a workflow (outbox + durable events)

```mermaid
sequenceDiagram
  participant W as Web
  participant A as API (NestJS)
  participant DB as Postgres (app)
  participant OB as JobOutboxPublisher
  participant JQ as Redis jobs stream
  participant R as Runtime worker
  participant LG as Postgres (langgraph)
  participant EQ as Redis events stream
  participant EC as RunEventsConsumer
  participant PH as Phoenix
  W->>A: POST /runs (workflowId, inputs, Idempotency-Key)
  A->>DB: BEGIN → insert runs(QUEUED) + job_outbox(start, dedupKey) → COMMIT
  A-->>W: 202 (runId, traceId)
  OB->>JQ: XADD start job (traceId, resolvedSpec)
  R->>JQ: XREADGROUP claim job
  R->>R: acquire run:lease + compile graph-spec
  loop each node
    R->>R: execute (model router / tool)
    R->>LG: checkpoint (node boundary)
    R->>PH: OTel span (traceId)
    R->>R: INCR run:seq → assign sequence
    R->>EQ: XADD event {eventId, sequence, type, traceId}
    R->>R: heartbeat lease
    EC->>EQ: XREADGROUP claim event
    EC->>DB: inbox dedup → insert/update run_steps, runs
    EC->>W: WebSocket step update
  end
  R->>EQ: XADD run.finished
  R->>JQ: XACK job
  EC->>DB: runs COMPLETED
  EC->>W: WebSocket run.finished
```

### 10.2 HITL pause/resume (idempotent decision)

```mermaid
sequenceDiagram
  participant R as Runtime worker
  participant LG as Postgres (langgraph)
  participant EQ as Redis events stream
  participant EC as RunEventsConsumer
  participant DB as Postgres (app)
  participant A as API
  participant W as Web
  participant Rv as Reviewer
  R->>R: Human Approval node → interrupt()
  R->>LG: checkpoint (paused state)
  R->>EQ: XADD approval.requested {eventId, sequence}
  R->>R: XACK job, release lease
  EC->>DB: projection → approval_requests + runs(AWAITING_APPROVAL)
  EC->>W: WebSocket approval.requested
  Rv->>W: approve / reject / edit
  W->>A: POST /approvals/:id/decision
  A->>DB: record decision (idempotent) + job_outbox(resume, dedupKey)
  A-->>W: 200
  A->>EQ: (via outbox) resume job enqueued
  R->>R: claim resume job, acquire lease
  R->>LG: resume from checkpoint(decision)
  R->>EQ: XADD subsequent events...
```

### 10.3 Cancel (pub/sub control path)

```mermaid
sequenceDiagram
  participant W as Web
  participant A as API
  participant PS as Redis pub/sub (control)
  participant R as Runtime worker (in-flight)
  W->>A: POST /runs/:id/cancel
  A->>PS: PUBLISH {runId, signal: cancel}
  A->>A: enqueue cancel job via job_outbox(cancel, dedupKey)
  R->>PS: receives cancel (between steps)
  R->>R: raise Canceled, checkpoint final state
  R->>R: XADD run.finished(canceled), release lease
```

## 11. Edge Cases & Failure Modes

| #   | Scenario                                                                    | Handling                                                                                                                                                                                 |
| --- | --------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| E1  | Runtime worker crashes mid-run                                              | Job unacked → `XAUTOCLAIM`; lease TTL expires; reconciler re-enqueues; resume from last **node-boundary** checkpoint                                                                     |
| E2  | API crashes                                                                 | Runs continue on workers; events buffered in Redis Streams; on restart API consumer resumes from last acked ID; inbox dedup prevents double projection; WS clients reconnect + reconcile |
| E3  | Duplicate run submission (double click / retry)                             | `Idempotency-Key` on Run; same key returns existing run; outbox `dedupKey` prevents duplicate job publish                                                                                |
| E4  | LLM timeout / rate limit / 5xx                                              | Per-call retry with exponential backoff + jitter; circuit breaker per provider; surface terminal error on the step                                                                       |
| E5  | Infinite/hot loop                                                           | Loop iteration caps; per-run guardrails (defaults ~50 steps / 100k tokens / $2 / 10 min, overridable)                                                                                    |
| E6  | Cost runaway                                                                | Per-run + per-workflow budget caps; stop + mark run `HALTED_BUDGET`                                                                                                                      |
| E7  | Human approval never actioned                                               | Run stays `AWAITING_APPROVAL` (checkpoint persisted, zero compute); optional timeout/escalation [SEAM]                                                                                   |
| E8  | Parallel branch partial failure                                             | MVP **`failurePolicy: fail_fast` only**: first branch error cancels siblings and fails the run                                                                                           |
| E9  | Large inter-node payloads                                                   | Cap state size; offload big artifacts to object storage, keep a reference in state [SEAM]; guard row sizes                                                                               |
| E10 | Concurrent workflow edits                                                   | Immutable versions + optimistic concurrency (version check on save); conflict surfaced to user                                                                                           |
| E11 | Invalid graph (cycle w/o exit, multi-trigger, dangling edge, type mismatch) | Rejected by validation pre-run (client + server mirror), fail loud                                                                                                                       |
| E12 | Missing/invalid provider key                                                | Validated at design/run start; fail loud with actionable message                                                                                                                         |
| E13 | Tool failure/timeout                                                        | Retry/timeout per tool; surface; optional fallback path via Decision node                                                                                                                |
| E14 | Resume race (duplicate decision / decision during checkpoint)               | Idempotent `POST /approvals/:id/decision`; state-machine guard rejects out-of-state transitions                                                                                          |
| E15 | Postgres connection exhaustion                                              | Connection pool + PgBouncer [SEAM]; bounded worker concurrency                                                                                                                           |
| E16 | Checkpoint table growth                                                     | Retention configurable (default: keep indefinitely); optional pruning/archival + partitioning [SEAM]                                                                                     |
| E17 | Secret leakage into traces/logs                                             | Redaction middleware on spans/logs; deny-list of sensitive fields                                                                                                                        |
| E18 | Poison/huge workflow (DoS)                                                  | Limits on node count/graph depth/payload; reject oversized specs                                                                                                                         |
| E19 | WebSocket disconnect                                                        | Client reconnect + reconcile via `GET /runs/:id` + `/steps`; events are fast path, DB is source of truth                                                                                 |
| E20 | Non-deterministic replay after crash                                        | Node-boundary checkpoints store step outputs in `nodes`; replay reuses them — **unless crash was mid-node before commit** (see §9.11)                                                    |
| E21 | Duplicate event delivery                                                    | `event_inbox` dedup by `eventId`; `(run_id, sequence)` monotonic guard                                                                                                                   |
| E22 | Outbox publish failure                                                      | Poller retries; `QUEUED` run without published job caught by reconciler                                                                                                                  |
| E23 | Double worker on same run                                                   | Per-run Redis lease; second worker aborts claim if lease held                                                                                                                            |
| E24 | Redis unavailable                                                           | API cannot enqueue (fail loud); in-flight workers continue until checkpoint; reconciler heals on recovery                                                                                |
| E25 | Side-effecting tool + crash                                                 | Tool idempotency key required; otherwise at-most-once not guaranteed (documented limitation)                                                                                             |

## 12. Scalability & Performance

**Core property:** every compute tier is **stateless**; durable state lives in Postgres/Redis/Phoenix, so we scale by
adding instances.

| Tier            | Scale strategy                              | Bottleneck            | Mitigation                                                                         |
| --------------- | ------------------------------------------- | --------------------- | ---------------------------------------------------------------------------------- |
| Web (Next.js)   | CDN/edge; stateless                         | —                     | Static/SSR caching                                                                 |
| API (NestJS)    | N replicas behind LB                        | Event consumer lag    | Horizontal replicas; each runs consumer group member; inbox dedup                  |
| Runtime workers | N workers on Redis consumer group           | Long runs             | Add workers; per-worker concurrency cap; per-run lease prevents double execution   |
| Redis           | Streams (jobs + events) + pub/sub (control) | Stream memory         | `MAXLEN ~`; separate streams; Redis Cluster [SEAM]                                 |
| Postgres        | Vertical + read replicas                    | Checkpoint write load | PgBouncer pooling; checkpoint retention; partition Run/RunStep; replicas for reads |
| Observability   | Phoenix vertical                            | High span volume      | Sampling; swap to Langfuse/ClickHouse at large scale [SEAM]                        |
| Model calls     | External                                    | Provider rate limits  | Per-provider concurrency caps, queuing, caching, fallback models                   |

```mermaid
flowchart LR
  subgraph s1 [Stage 1 - Laptop / MVP]
    a1["1x web + 1x api + 1x worker"] --> b1["Postgres + Redis + Phoenix (compose)"]
  end
  subgraph s2 [Stage 2 - Team / self-host]
    a2["api x2 + workers xN"] --> b2["Postgres + PgBouncer + Redis + Phoenix"]
  end
  subgraph s3 [Stage 3 - Org / cloud]
    a3["api autoscale + worker pools"] --> b3["Postgres + replicas, Redis Cluster, ClickHouse-backed obs, object storage"]
  end
  s1 --> s2 --> s3
```

**Performance tactics:** asyncio runtime (I/O-bound LLM calls), lazy-loaded canvas node bodies, event-driven UI
(no polling), connection pooling, checkpoint pruning, and DB indexes on hot query paths (defined in Doc 03).

**Honest limits:** scales cleanly to org-level workloads; watch-items are Postgres checkpoint write volume,
Redis Stream retention, and provider rate limits — all capacity/config changes along the seams above, not re-architecture.

## 13. Technology Stack

| Layer          | Choice                                                                 |
| -------------- | ---------------------------------------------------------------------- |
| Frontend       | Next.js, React Flow, Zustand, Tailwind/shadcn                          |
| API            | NestJS + TypeORM                                                       |
| Runtime        | Python, asyncio worker + LangGraph, FastAPI (health/debug only)        |
| DB             | PostgreSQL — `app` + `langgraph` schemas (+ PgBouncer at scale [SEAM]) |
| Queue + events | Redis Streams (jobs + events); pub/sub (control/cancel only)           |
| Observability  | Arize Phoenix + OpenTelemetry                                          |
| Local models   | Ollama (optional compose profile)                                      |
| Test models    | FakeModel (test mode only; never production)                           |
| Monorepo       | pnpm + Turborepo (TS) + uv (Python)                                    |

## 14. Deployment View (Docker Compose — localhost-safe)

```mermaid
flowchart TB
  subgraph compose [docker compose up]
    web["web (Next.js)"]
    api["api (NestJS)"]
    rt["runtime worker (Python asyncio)"]
    pg[("postgres")]
    redis[("redis")]
    ph["phoenix"]
    ol["ollama (optional profile)"]
  end
  web -->|"localhost:3001"| api
  api --> redis --> rt
  api --> pg
  rt --> pg
  rt --> ph
  rt --> ol
```

**Localhost-safe binding (MVP):**

- Browser-facing URLs use **`localhost` ports**, not Docker internal hostnames (e.g., `NEXT_PUBLIC_API_URL=http://localhost:3001`, `NEXT_PUBLIC_WS_URL=http://localhost:3001`).
- Inter-service URLs inside compose use service names (`postgres`, `redis`, `phoenix`).
- Phoenix UI linked from Run Viewer at `http://localhost:6006` (or mapped port).
- One command starts all services; scale workers via `docker compose up --scale runtime=N`.
- Keys via `.env`; bundled templates available via `GET /templates` (clone-on-demand, not auto-mutating boot).
- **[SEAM]** Helm/K8s + managed cloud (Phase 2/3) via compose overrides/manifests.

## 15. Design Seams for Deferred Modules

| Module                            | Attaches at                                              | Seam in MVP                                      |
| --------------------------------- | -------------------------------------------------------- | ------------------------------------------------ |
| Connector Hub (MCP)               | Runtime tool registry → generic MCP client               | Tool registry abstraction + idempotency contract |
| Registry                          | New API module + catalog UI over versioned entities      | Versioning + entity model                        |
| Governance (identity/RBAC/policy) | Policy plane between API and runtime; per-agent identity | Auth middleware seam; authority split            |
| Evaluation                        | Runtime batch mode + datasets + scorers                  | Run abstraction + telemetry                      |
| Multi-user/SaaS                   | AuthN/Z + `workspace_id` scoping on entities             | Stateless services; column plan                  |
| More engines                      | New `OrchestrationEngine` impls                          | Adapter interface                                |
| Separate event bus                | Replace Redis event stream                               | Envelope + inbox dedup interface unchanged       |

## 16. Quality-Attribute Tactics (ISO 25010)

- **Interaction capability (priority):** controlled canvas (<100ms), schema-driven forms, realtime feedback, clear errors.
- **Reliability (priority):** node-boundary checkpointing, transactional outbox, event inbox dedup, per-run lease, reconciler, DLQ, idempotent HITL, fail-loud.
- **Maintainability:** module boundaries, adapters, one graph-spec, subscriber-driven counters.
- **Flexibility/Scalability:** stateless tiers, stream decoupling, store adapters, consumer groups.
- **Security/Safety:** secret injection + redaction, approval gating, per-run guardrails; identity/policy [SEAM].
- **Performance:** asyncio workers, event-driven UI, pooling, indexing.

## 17. Architecture Decision Records

| ADR    | Decision                                                                                                                                                                                                                                      | Status          |
| ------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------- |
| ADR-1  | Frontend TS/Next.js + Python runtime                                                                                                                                                                                                          | Accepted        |
| ADR-2  | Runtime = Python + LangGraph via `OrchestrationEngine` adapter                                                                                                                                                                                | Accepted        |
| ADR-3  | Graph-spec shared contract (TS types + Pydantic + JSON Schema)                                                                                                                                                                                | Accepted        |
| ADR-4  | **T1 topology** (NestJS API + Python runtime)                                                                                                                                                                                                 | Accepted        |
| ADR-5  | **PostgreSQL** — `app` (domain/projections) + `langgraph` (checkpoints)                                                                                                                                                                       | Accepted        |
| ADR-6  | **Redis Streams** for jobs **and** runtime events; **pub/sub only** for cancel/control                                                                                                                                                        | Accepted (v1.1) |
| ADR-7  | Observability = Arize Phoenix via OpenTelemetry + trace correlation                                                                                                                                                                           | Accepted        |
| ADR-8  | Queue-decoupled, stateless asyncio workers                                                                                                                                                                                                    | Accepted        |
| ADR-9  | **Runtime never writes `app` schema**; API owns projections from durable events                                                                                                                                                               | Accepted (v1.1) |
| ADR-10 | Transactional **`job_outbox`** (API): **multiple rows per run** (`start`/`resume`/`cancel`) with unique **`dedupKey`** + **event inbox/dedup** (API)                                                                                          | Accepted (v1.1) |
| ADR-11 | Event envelope: **`eventId` + per-run `sequence`**; runtime assigns via **Redis `INCR`** before `XADD`; API validates/orders only                                                                                                             | Accepted (v1.1) |
| ADR-12 | Per-run **Redis lease + heartbeat**; stale run reconciler                                                                                                                                                                                     | Accepted (v1.1) |
| ADR-13 | Checkpoint at **node boundaries**; side-effect idempotency explicit (no magic replay)                                                                                                                                                         | Accepted (v1.1) |
| ADR-14 | RunState channels: **`input` / `nodes` / `meta`**; `meta` exact fields camelCase; **`sessionMemory` only in `meta.sessionMemory`**                                                                                                            | Accepted (v1.1) |
| ADR-15 | Condition AST: leaf **`{field,op,value?}`** or **`{all:[...]}`** / **`{any:[...]}`** (no `op`/`args` groups); parallel **`branches: {id,label}`** + explicit **`joinNodeId`**; MVP **`joinPolicy: all`**, **`failurePolicy: fail_fast`** only | Accepted (v1.1) |
| ADR-16 | **Teams not versioned**; `resolvedSpec` snapshots current roster + pinned **agent** versions at run start                                                                                                                                     | Accepted (v1.1) |
| ADR-17 | Templates: **clone-on-demand** via `POST /templates/:id/instantiate`                                                                                                                                                                          | Accepted (v1.1) |
| ADR-18 | HITL: **`POST /approvals/:id/decision`**; idempotent resume                                                                                                                                                                                   | Accepted (v1.1) |
| ADR-19 | **FakeModel** provider test-only (enabled only in test mode)                                                                                                                                                                                  | Accepted (v1.1) |

## 18. Risks

- Polyglot 3-service complexity → mitigated by the graph-spec contract + generated types + clear queue/event boundaries.
- Postgres checkpoint write volume at scale → pooling, retention, partitioning.
- Redis Stream memory → `MAXLEN ~` trimming for events; DLQ monitoring.
- Phoenix less feature-rich than Langfuse → OTel exporter swappable (no lock-in).
- LangGraph API churn → isolated behind the adapter.
- Side-effect replay ambiguity → mitigated by idempotency keys on tools + honest §9.11 boundaries (not hidden).

## 19. Resolved Decisions (final)

- Parallel-branch failure: **`fail_fast` only** (MVP) — cancel siblings, fail the run; **`joinPolicy: all` only**.
- Parallel branches: **`{ id, label }`**; graph edges use **`sourceHandle = branch.id`**; **`joinNodeId` explicit** (required).
- Condition AST: leaf **`{field, op, value?}`** or groups **`{all: [...]}`** / **`{any: [...]}`** — no **`{op, args}`** form.
- Event **`sequence`**: runtime assigns via **Redis `INCR aios:run:seq:{runId}`** before `XADD`; API
  **never assigns** — validates, dedups, orders.
- RunState **`meta`**: exact fields **`runId`, `workflowVersionId`, `schemaVersion`, `startedAt`, `steps`, `tokens`, `costUsd`, `traceId`, `loopCounters`, `sessionMemory`** — all **camelCase** cross-language.
- Session memory: **only `meta.sessionMemory`**, keyed by node/output key, checkpointed.
- **`job_outbox`**: **multiple records per run** (`start`/`resume`/`cancel`); **unique `dedupKey`** per row — not one row per run.
- Teams: **not versioned**; `resolvedSpec` snapshots **current roster + member agent versions**.
- FakeModel: **test-only**, enabled **only in test mode**.
- Per-run guardrail defaults: **~50 steps / 100k tokens / $2 / 10 min** (user-overridable per workflow).
- Checkpoint retention: **keep indefinitely (configurable)**; pruning/archival/partitioning available as [SEAM].
- Runtime events: **Redis Streams** (not pub/sub) — durable, replayable, consumer-group processed by API.
- Cancel path: **pub/sub for low-latency interrupt** + cancel job on outbox (belt-and-suspenders).
- Run projections: **API-only writes to `app`** from inbox-deduped events; runtime writes **`langgraph` checkpoints only**.
- HITL endpoint: **`POST /approvals/:id/decision`** (not `/runs/:id/decision`).
- Template seed: **clone-on-demand**; no destructive auto-seed on API boot.
- Compose: **localhost-safe** public URLs for browser; internal service DNS for container-to-container.
- Condition authoring: **structured AST** via the MVP visual builder; AI-assisted generation and CEL are
  deferred Phase-2 [SEAM] authoring modes.

Doc 2 approved (v1.1). Proceeding to Doc 3 (Database Design).
