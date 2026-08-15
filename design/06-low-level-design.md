# AIOS — Design Doc 6: Low-Level Design (LLD)

| Field     | Value                                                                                                                                                              |
| --------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Document  | 06 — Low-Level Design                                                                                                                                              |
| Project   | AI Agent Operating System (AIOS)                                                                                                                                   |
| Status    | **v1.1 (Approved — implementation-ready)**                                                                                                                         |
| Depth     | Formal / thorough (modules, classes, algorithms, sequences)                                                                                                        |
| Traces to | [01](01-requirements-and-scope.md), [02](02-system-architecture.md), [03](03-database-design.md), [04](04-api-and-integration-design.md), [05](05-ui-ux-design.md) |
| Next doc  | — (design set complete)                                                                                                                                            |

> Turns the architecture (Doc 02), contracts (Doc 04), and data model (Doc 03) into **implementable detail**:
> monorepo layout, per-service module/class breakdown, core algorithms (validation, compilation, condition eval,
> guardrails, recovery), state machines, error taxonomy, and code-level sequences. Signatures are illustrative
> (TS/Python), not final. `[SEAM]` marks a deferred extension point only — no open questions remain in this doc.

---

## 1. Purpose & Traceability

This is the last design doc; it is concrete enough to start building. Every module maps to a functional
requirement and consumes a Doc-04 contract. The **graph-spec** (Doc 04 §3) is the linchpin; most LLD complexity
lives in **validating**, **compiling**, and **executing** it.

### 1.1 Locked decisions (v1.1)

| Area                 | Decision                                                                                                                                     |
| -------------------- | -------------------------------------------------------------------------------------------------------------------------------------------- |
| Monorepo             | pnpm + Turborepo + uv                                                                                                                        |
| Cross-language types | **Schema-first JSON Schema codegen** — `json-schema-to-typescript` (TS) + `datamodel-code-generator` (Pydantic); drift fails CI              |
| Python worker        | **Custom asyncio Redis Streams consumer** — native `XREADGROUP`, `XACK`, `XAUTOCLAIM`; no Celery/arq/saq                                     |
| Orchestration        | **`OrchestrationEngine` protocol** with **`LangGraphEngine`** as the sole MVP implementation                                                 |
| Authority split      | **Runtime never writes `app` schema**; runtime emits Redis events + writes `langgraph` checkpoints only; **API owns all domain projections** |
| Realtime path        | Runtime → Redis event stream → API idempotent projector → WebSocket                                                                          |

---

## 2. Monorepo Layout

```text
aios/
  package.json                      # pnpm workspace root
  turbo.json                        # Turborepo pipeline (build, test, codegen, lint)
  docker-compose.yml
  pnpm-workspace.yaml
  packages/
    shared/                         # graph-spec JSON Schema + generated TS types + enums (source of truth)
      schema/
        graph-spec.schema.json
        condition.schema.json
        node-properties/
          trigger.schema.json
          agent.schema.json
          team.schema.json
          decision.schema.json
          loop.schema.json
          parallel.schema.json
          human-approval.schema.json
          tool.schema.json
        enums.schema.json
        redis-envelope.schema.json    # job + event envelope schemas
      scripts/
        codegen.ts                    # json-schema-to-typescript + datamodel-code-generator orchestration
      src/
        generated/                    # json-schema-to-typescript output (TS)
        node-registry.ts              # NODE_REGISTRY (8 node types)
        condition.ts                  # Condition AST types + helpers
        redis-envelope.ts             # generated + runtime validators
        problem-details.ts
        index.ts
      fixtures/golden/              # golden graph-spec + condition fixtures (parity tests)
  apps/
    web/                              # Next.js (App Router) + React Flow + Zustand + TanStack Query
      app/
        layout.tsx
        page.tsx
        workflows/
          page.tsx
          [id]/edit/page.tsx
        runs/
          page.tsx
          [id]/page.tsx
        approvals/
          page.tsx
          [id]/page.tsx
        agents/
          page.tsx
          [id]/page.tsx
        teams/
          page.tsx
        templates/page.tsx
      src/
        features/
          builder/                    # canvas, palette, config panel, validation console
          runs/                       # run monitor, timeline, graph overlay
          agents/
          teams/
          approvals/                  # inbox + detail (HITL)
          templates/
        lib/
          api/                        # typed REST client
          ws/                         # Socket.IO client + reconnect reconcile
          schema-form/                # JSON-Schema → react-hook-form
          avatars/                    # DiceBear wrapper
          a11y/                       # focus traps, live regions, keyboard nav helpers
        stores/
          canvas.store.ts
          run.store.ts
        components/ui/                # shadcn primitives
      e2e/                            # Playwright: builder, run, approve flows
    api/                              # NestJS + TypeORM
      src/
        main.ts
        app.module.ts
        modules/
          workspaces/                 # bootstrap + default workspace
            workspaces.module.ts
            workspaces.controller.ts
            workspaces.service.ts
            entities/workspace.entity.ts
          agents/
            agents.module.ts
            agents.controller.ts
            agents.service.ts
            agent-versions.service.ts
            agent-version.subscriber.ts   # denorm: agents.version_count, current_version_id
            entities/{agent,agent-version,agent-version-tool}.entity.ts
          teams/
            teams.module.ts
            teams.controller.ts
            teams.service.ts
            entities/{team,team-member}.entity.ts
          workflows/
            workflows.module.ts
            workflows.controller.ts
            workflows.service.ts
            graph-validator.service.ts
            workflow-version.subscriber.ts  # denorm: workflows.version_count, current_version_id
            entities/{workflow,workflow-version}.entity.ts
          runs/
            runs.module.ts
            runs.controller.ts
            runs.service.ts
            job-outbox.service.ts     # transactional outbox → Redis jobs
            run-lease.service.ts      # Redis-only per-run lease (no app DB columns)
            run.subscriber.ts         # denorm: workflows.run_count, runs.duration_ms
            run-step.subscriber.ts    # denorm: runs.total_tokens, total_cost_usd
            entities/{run,run-step,job-outbox,event-inbox,processed-event}.entity.ts
          hitl/
            hitl.module.ts
            approvals.controller.ts
            approvals.service.ts
            entities/approval-request.entity.ts
          templates/
            templates.module.ts
            templates.controller.ts
            templates.service.ts
            entities/template.entity.ts
          tools/
            tools.module.ts
            tools.controller.ts
            tools.service.ts
            entities/tool.entity.ts
          providers/
            providers.module.ts
            providers.controller.ts
            providers.service.ts
          realtime/
            realtime.module.ts
            run-events-inbox.consumer.ts   # Redis Streams → idempotent projector
            run-events-projector.service.ts
            run-events-dlq.service.ts
            realtime.gateway.ts
          secrets/
            secrets.module.ts
            secrets.service.ts
            entities/secret.entity.ts
        common/
          db/
            typeorm.config.ts
            transaction.helper.ts
          redis/
            redis.module.ts
            streams.client.ts
          errors/
            problem-details.filter.ts
            domain-errors.ts
          validation/
            ajv.module.ts
          health/
            health.controller.ts
        migrations/
          ddl/
          dml/                        # tools catalog + SDLC template seed
      test/
        unit/                           # GraphValidator, projector, lease logic
        integration/                    # Nest modules, job_outbox, inbox, module-local subscribers
        contract/                       # Redis envelope golden fixtures
    runtime/                            # Python 3.12 + LangGraph (uv-managed)
      pyproject.toml
      aios_runtime/
        __init__.py
        main.py                         # asyncio entrypoint
        worker.py                       # custom asyncio Redis Streams consumer loop
        lease.py                        # per-run lease acquire/renew/release + heartbeat
        dispatcher.py                   # job routing: start | resume | cancel
        engine/
          protocol.py                   # OrchestrationEngine Protocol
          langgraph_engine.py           # LangGraphEngine (MVP)
          compiler.py                   # graph-spec → LangGraph StateGraph
        executors/
          __init__.py
          base.py
          trigger.py
          agent.py
          team.py
          decision.py
          loop.py
          parallel.py
          human_approval.py
          tool.py
        harness/
          agent_harness.py              # ReAct + reliability layers
          memory.py                     # run-scoped checkpointed memory
          guardrails.py
        router/
          model_router.py
          providers/{openai,anthropic,ollama,fake_model}.py  # fake_model: test-only (explicit flag)
          circuit_breaker.py
        tools/
          registry.py
          http_request.py               # SSRF-safe HTTP tool
          builtins.py
        state/
          run_state.py                  # canonical RunState TypedDict + reducers
          condition.py                  # Condition AST evaluator
          templating.py                 # {{path}} resolver
        checkpoint/
          postgres_saver.py             # PostgresSaver wiring (langgraph schema)
          commit_policy.py              # when to checkpoint; replay boundaries
        events/
          emitter.py                    # XADD aios:run:events with envelope
          envelope.py                   # pydantic mirror of redis-envelope schema
        telemetry/
          tracer.py                     # OTel → Phoenix; trace_id propagation
          redaction.py                  # span/log/event scrubber
        models/                         # generated Pydantic from shared schema
          graph_spec.py
          condition.py
          redis_envelope.py
        recovery/
          sweep.py                      # XAUTOCLAIM + stale run reconciliation hooks
        control/
          cancel_listener.py            # aios:run:control pub/sub
        api/
          fastapi_app.py                # GET /health, GET /runs/:id/state (debug only)
      tests/
        unit/                           # condition, templating, reducers, SSRF, redaction
        integration/                    # compiler, all 8 executors, harness, checkpoint replay
        contract/                       # Redis envelope parity vs shared fixtures
        recovery/                       # crash mid-node, XAUTOCLAIM resume
```

- **Type parity:** `packages/shared` holds JSON Schema; TS types generated for `web` + `api`; Pydantic models
  generated for runtime. Parity enforced by **golden-fixtures** corpus (§15) run in CI for both languages.
- **Codegen is mandatory:** hand-editing generated files is forbidden; change schema → run `pnpm codegen` → commit
  both schema and generated output.

---

## 3. Shared Package (`packages/shared`)

### 3.1 Schema files (source of truth)

- **`schema/graph-spec.schema.json`** — envelope (Doc 04 §3.1) + `$defs` for each of the 8 node `properties`
  and edge shapes.
- **`schema/condition.schema.json`** — canonical **Condition AST** (§7.3); stored in decision/loop nodes and
  produced by the MVP visual builder; AI-assisted generation and CEL are Phase-2 `[SEAM]` authoring modes
  that must emit this same AST.
- **`schema/redis-envelope.schema.json`** — job and event envelope shapes (§8).
- **Enums** (mirror Doc 03 §6): `NodeType`, `RunStatus`, `StepStatus`, `ApprovalStatus`, `ApprovalAction`,
  `ModelProvider`, `TriggerType`, `MemoryType`, `ToolKind` — exported as TS `const` objects (no magic strings).

### 3.2 Node registry

Declarative metadata per node type used by BOTH the UI (palette + form) and validators:

```ts
export interface NodeTypeDef {
  type: NodeType;
  label: string;
  icon: string; // lucide id
  propertiesSchema: JSONSchema7; // drives schema-form + validation
  outHandles: (props: unknown) => string[]; // decision → condition ids + 'default'
  maxOut?: number;
}
export const NODE_REGISTRY: Record<NodeType, NodeTypeDef> = {/* 8 entries */};
```

### 3.3 Condition AST (canonical stored form)

```ts
type Condition =
  | { field: string; op: ComparisonOp; value?: unknown }
  | { all: Condition[] }
  | { any: Condition[] };

type ComparisonOp =
  "eq" | "ne" | "gt" | "gte" | "lt" | "lte" | "contains" | "exists" | "in";
```

- `field` is a dot-path into evaluation context (`input.*`, `nodes.<outputKey>.*`, `meta.*`).
- Each node is exactly one of: **leaf** (`field`/`op`/`value`), **`all`**, or **`any`** — no `kind`/`conditions`/`not`.
- The MVP visual builder produces this AST; runtime and API validators consume it identically.
- Legacy string `expression` fields are invalid in graph-spec v1 and fail validation explicitly.

### 3.4 Error model

RFC-7807 `ProblemDetails` type (Doc 04 §2) shared by API and web.

### 3.5 Codegen pipeline

```bash
# packages/shared/scripts/codegen.ts
json-schema-to-typescript  → packages/shared/src/generated/*.ts
datamodel-code-generator   → apps/runtime/aios_runtime/models/*.py
```

Run via `pnpm codegen` in CI; drift fails the build.

---

## 4. Control-Plane API (NestJS) LLD

### 4.1 Module boundaries & ownership

Each Nest module **owns its TypeORM entities and repositories**. Cross-module access is **via exported services
only** — never inject another module's repository.

| Module           | Controllers          | Services                                                               | Entities (owned)                                           | Repositories (owned)                                           |
| ---------------- | -------------------- | ---------------------------------------------------------------------- | ---------------------------------------------------------- | -------------------------------------------------------------- |
| WorkspacesModule | WorkspacesController | WorkspacesService, BootstrapService                                    | workspaces                                                 | WorkspaceRepository                                            |
| AgentsModule     | AgentsController     | AgentsService, AgentVersionsService                                    | agents, agent_versions, agent_version_tools                | Agent*, AgentVersion* repos                                    |
| TeamsModule      | TeamsController      | TeamsService                                                           | teams, team_members                                        | Team*, TeamMember* repos                                       |
| WorkflowsModule  | WorkflowsController  | WorkflowsService, GraphValidatorService                                | workflows, workflow_versions                               | Workflow*, WorkflowVersion* repos                              |
| RunsModule       | RunsController       | RunsService, JobOutboxService, RunLeaseService                         | runs, run_steps, job_outbox, event_inbox, processed_events | Run*, RunStep*, JobOutbox*, EventInbox*, ProcessedEvent* repos |
| HitlModule       | ApprovalsController  | ApprovalsService                                                       | approval_requests                                          | ApprovalRequestRepository                                      |
| TemplatesModule  | TemplatesController  | TemplatesService                                                       | templates                                                  | TemplateRepository                                             |
| ToolsModule      | ToolsController      | ToolsService                                                           | tools                                                      | ToolRepository                                                 |
| ProvidersModule  | ProvidersController  | ProvidersService                                                       | —                                                          | —                                                              |
| RealtimeModule   | RealtimeGateway      | RunEventsInboxConsumer, RunEventsProjectorService, RunEventsDlqService | —                                                          | uses RunsModule + HitlModule **services** only                 |
| SecretsModule    | —                    | SecretsService                                                         | secrets                                                    | SecretRepository                                               |

**Denormalization rule:** counters and aggregates (`version_count`, `current_version_id`, `run_count`,
`total_tokens`, `total_cost_usd`, `duration_ms`) are updated **only** by TypeORM subscribers registered in
the **owning module** (e.g. `agents/agent-version.subscriber.ts`, `workflows/workflow-version.subscriber.ts`,
`runs/run.subscriber.ts`, `runs/run-step.subscriber.ts`). Services never manually increment these fields.

### 4.2 Workspaces & bootstrap

- **`BootstrapService.onModuleInit()`** (Runs after migrations):
  1. If no workspace exists → insert default workspace `{ id: DEFAULT_WS_ID, name: 'Default' }`.
  2. Run DML seed if `tools` / SDLC template empty (Doc 03 §12).
- **`GET /workspaces/current`** → default workspace in MVP (multi-workspace switcher is `[SEAM]`).
- All create endpoints attach `workspace_id = current workspace` (column already on entities, Doc 03 §5.1).

### 4.3 Key service contracts

```ts
class WorkflowsService {
  createVersion(workflowId: string, spec: GraphSpec): Promise<WorkflowVersion>;
  validate(spec: GraphSpec): ValidationResult; // GraphValidatorService (§7.1)
}

class RunsService {
  start(dto: StartRunDto, idempotencyKey?: string): Promise<{ runId: string }>;
  cancel(runId: string): Promise<void>;
  reconcileStaleRuns(): Promise<number>; // cron: queued/running without lease
}

class JobOutboxService {
  // Transactional outbox: insert run + job_outbox row(s) in same DB tx; background dispatcher XADDs to Redis
  enqueueInTx(
    em: EntityManager,
    run: Run,
    job: RunJobEnvelope,
    dedupKey: string,
  ): Promise<void>;
  dispatchPending(batchSize: number): Promise<void>; // polls job_outbox, XADD, marks published
}

class RunLeaseService {
  // Redis-only — no app.runs lease columns; reconciler reads Redis, not DB
  acquire(runId: string, workerId: string, ttlMs: number): Promise<boolean>;
  heartbeat(runId: string, workerId: string): Promise<void>; // extends Redis TTL
  release(runId: string, workerId: string): Promise<void>;
  isHeld(runId: string): Promise<{ workerId: string; expiresAt: Date } | null>;
}

class ApprovalsService {
  decide(approvalId: string, dto: ApprovalDecisionDto): Promise<void>; // idempotent; enqueues resume
}

class RunEventsProjectorService {
  project(envelope: RunEventEnvelope): Promise<ProjectResult>; // idempotent by (runId, sequence)
}
```

### 4.4 Run submission (idempotency + snapshot + outbox)

1. Validate workflow version exists; run `GraphValidatorService` → 422 on failure.
2. If `Idempotency-Key` maps to existing run → return `{ runId }` (dedup, E3).
3. **Resolve + freeze `resolved_spec`:**
   - Replace every `agentRef.version = "current"` with concrete `agent_version_id` + embedded version snapshot.
   - **Team snapshot (teams are not versioned — no `teamVersionId`):** for each `team` node, embed
     `teamSnapshots[teamId]: { teamId, members: [{ agentVersionId, role, order }], supervisorAgentVersionId? }`
     from the **current roster** at run start (reproducibility even if roster changes later).
4. In one transaction: insert `runs(status=QUEUED)`, insert `job_outbox` row with `RunJobEnvelope(type=start)` and
   unique `dedupKey`.
5. Return `202 { runId }`.
6. **`JobOutboxService.dispatchPending`** (interval + on-demand) XADDs to `aios:run:jobs`, marks outbox `published`.

### 4.5 Outbox dispatcher (`job_outbox`)

```
every DISPATCH_INTERVAL_MS:
  rows = SELECT * FROM job_outbox
         WHERE status = 'pending' AND available_at <= now()
         ORDER BY created_at LIMIT batch
  for row in rows:
    XADD aios:run:jobs * payload=row.payload
    UPDATE job_outbox SET status='published', published_at=now()
      WHERE id=row.id AND status='pending'
```

- **`job_outbox` table (multiple rows per run are normal — `start`, `resume`, `cancel` each get a row):**

| Column                      | Notes                                                       |
| --------------------------- | ----------------------------------------------------------- |
| `id`                        | application-generated UUIDv7 PK; serialized as wire `jobId` |
| `run_id`                    | FK → runs                                                   |
| `job_type`                  | `start` \| `resume` \| `cancel`                             |
| `dedup_key`                 | unique per enqueue; idempotent publish + worker dedup       |
| `payload`                   | jsonb — full `RunJobEnvelope`                               |
| `payload_hash`              | hash for integrity / duplicate detection                    |
| `status`                    | `pending` \| `published` \| `failed`                        |
| `attempts`                  | publish retry count                                         |
| `available_at`              | do not dispatch before this timestamp                       |
| `published_at`              | null until Redis XADD succeeds                              |
| `last_error`                | null or last publish failure message                        |
| `created_at` / `updated_at` | timestamps                                                  |

- Guarantees: run row exists before Redis job; no lost starts on API crash after commit.

### 4.6 Event inbox, idempotent projector, DLQ

**`RunEventsInboxConsumer`** — Redis Streams consumer group `api-consumers` on `aios:run:events`:

```
on message envelope:
  if event_inbox.exists(run_id, sequence_no=envelope.sequence): XACK; return   // idempotent dedup
  try:
    INSERT event_inbox(id=eventId, run_id, sequence_no=envelope.sequence, event_type, payload)
    RunEventsProjectorService.project(envelope)                                  // single DB tx
    INSERT processed_events(event_inbox_id, run_id, processed_at)
    RealtimeGateway.emit(mapToWsEvent(envelope))                                 // §4.8
    XACK
  except RetryableProjectorError:
    leave pending                                                  // reclaim later
  except TerminalProjectorError:
    XADD aios:run:events:dlq * original=envelope error=...
    XACK                                                           // don't block stream
```

**Per-run `sequence` (wire name):** every event envelope carries monotonically increasing **`sequence`** (int, per
`runId`). **Runtime assigns `sequence` only** — `INCR aios:run:seq:{runId}` immediately before `XADD`. The API
**validates, deduplicates, and orders** by `(runId, sequence)` mapped to DB column **`sequence_no`**; it **never
assigns** `sequence`. Projector applies events in `sequence` order; if `sequence > expected+1`, buffer in
memory/redis short-TTL buffer up to `REORDER_WINDOW_MS` then fail to DLQ if gap persists (out-of-order protection).

**`event_inbox` table:** `{ id (event id), run_id, sequence_no, event_type, payload, received_at }` — unique
`(run_id, sequence_no)`.

**`processed_events` table:** `{ id, event_inbox_id FK, run_id, processed_at }` — unique `(event_inbox_id)`.

**Projector responsibilities (API owns projections — runtime never writes `app`):**

| Event type           | DB writes                                                              |
| -------------------- | ---------------------------------------------------------------------- |
| `run.status_changed` | `UPDATE runs SET status=...` (guarded transition, E14)                 |
| `step.started`       | `INSERT run_steps(..., status=running)`                                |
| `step.finished`      | `UPDATE run_steps SET status, output, tokens, cost, latency, error`    |
| `approval.requested` | `INSERT approval_requests(status=pending)` + run → `awaiting_approval` |
| `run.finished`       | `UPDATE runs SET status, duration_ms, error`                           |

Subscribers fire on insert/update to maintain denorm totals. **Leases are not projected** — no `runs.lease_*`
columns; heartbeat/lease state lives in Redis only (§4.7).

### 4.7 Per-run lease, heartbeat, stale reconciliation (Redis-only)

- **Leases live in Redis only** — key `aios:run:lease:{runId}` = `{ workerId, expiresAt }` with TTL. No
  `runs.lease_*` columns; the projector does **not** write lease state to `app`.
- Runtime acquires lease at job start via `lease.py` / worker heartbeat loop; extends TTL after each completed node.
- **`RunsService.reconcileStaleRuns()`** (cron every `RECONCILE_INTERVAL_MS`) queries **`RunLeaseService.isHeld()`**
  (Redis), not DB columns:
  - `status=queued` and `created_at < now - QUEUED_STALE_MS` → mark `failed` with error `STALE_QUEUED` (outbox
    redispatch attempt first).
  - `status=running` and Redis lease missing/expired → mark `failed` with error `WORKER_LOST`; enqueue recovery job
    OR wait for XAUTOCLAIM (runtime recovery sweep picks up).
  - `status=awaiting_approval` → no lease required (zero compute).

### 4.8 Realtime gateway

- Socket.IO namespace `/runs`; client emits `subscribe { runId }` → joins room `run:{runId}`.
- Events mapped from projected state (Doc 04 §5); gateway reads projector output, not raw Redis.
- **Runtime → WebSocket type mapping (canonical):**

| Runtime event (`aios:run:events`) | WebSocket `type`     | `data`                                                |
| --------------------------------- | -------------------- | ----------------------------------------------------- |
| `run.status_changed`              | `run.status`         | `{ status }` — omit `previousStatus` on WS            |
| `step.started`                    | `step.started`       | same shape (subset fields on WS)                      |
| `step.progress`                   | `step.progress`      | same shape                                            |
| `step.finished`                   | `step.finished`      | same shape (outputSummary on WS)                      |
| `approval.requested`              | `approval.requested` | same shape                                            |
| `run.finished`                    | `run.finished`       | `{ status, totals: { tokens, costUsd, durationMs } }` |

- Multi-instance fan-out via Redis Socket.IO adapter.

### 4.9 Subscribers (denormalization only — co-located with owning module)

| Subscriber                | Module path                                | Entity            | Updates                                                      |
| ------------------------- | ------------------------------------------ | ----------------- | ------------------------------------------------------------ |
| AgentVersionSubscriber    | `agents/agent-version.subscriber.ts`       | agent_versions    | `agents.version_count`, `agents.current_version_id`          |
| WorkflowVersionSubscriber | `workflows/workflow-version.subscriber.ts` | workflow_versions | `workflows.version_count`, `workflows.current_version_id`    |
| RunSubscriber             | `runs/run.subscriber.ts`                   | runs              | `workflows.run_count`; `runs.duration_ms` on terminal status |
| RunStepSubscriber         | `runs/run-step.subscriber.ts`              | run_steps         | `runs.total_tokens`, `runs.total_cost_usd`                   |

Registered in each owning module's `*.module.ts`. **No module other than the owner registers subscribers for that
entity.**

### 4.10 Validation seam

`GraphValidatorService` (API) is authoritative; web runs a **lightweight mirror** for instant UX; runtime
re-validates defensively before compiling. All three use shared JSON Schema + semantic rules (§7.1).

---

## 5. Runtime Worker (Python + LangGraph) LLD

### 5.1 Custom asyncio Redis Streams worker (`worker.py`)

```python
async def main():
    await ensure_consumer_group("aios:run:jobs", "runtime-workers")
    await ensure_consumer_group("aios:run:events", "api-consumers")  # API owns; runtime only XADDs
    asyncio.create_task(cancel_listener())                             # aios:run:control pub/sub
    asyncio.create_task(heartbeat_loop())                              # renews active run leases
    await recovery_sweep()                                             # §7.11 XAUTOCLAIM

    while True:
        entries = await xreadgroup(
            stream="aios:run:jobs", group="runtime-workers",
            consumer=CONSUMER_NAME, count=BATCH, block_ms=BLOCK_MS,
        )
        for entry in entries:
            job = RunJobEnvelope.model_validate_json(entry.fields["payload"])
            try:
                await dispatch(job)                                    # §5.2
                await xack("aios:run:jobs", "runtime-workers", entry.id)
            except RetryableError:
                pass                                                   # unacked → XAUTOCLAIM later
            except TerminalError as e:
                await emit_run_failed(job.run_id, e)
                await xack("aios:run:jobs", "runtime-workers", entry.id)
```

**Locked:** no Celery, arq, or saq — full control of consumer groups, pending entries, and `XAUTOCLAIM`.

### 5.2 Job dispatcher (`dispatcher.py`)

| `job.type` | Action                                                        |
| ---------- | ------------------------------------------------------------- |
| `start`    | compile spec → `engine.start(plan, inputs, run_id)`           |
| `resume`   | `engine.resume(run_id, decision)`                             |
| `cancel`   | set in-memory cancel flag + `engine.cancel(run_id)` if active |

### 5.3 OrchestrationEngine protocol (`engine/protocol.py`)

```python
class OrchestrationEngine(Protocol):
    def compile(self, spec: GraphSpec) -> ExecutionPlan: ...
    async def start(self, plan: ExecutionPlan, inputs: dict, run_id: str) -> None: ...
    async def resume(self, run_id: str, decision: ApprovalDecision) -> None: ...
    async def cancel(self, run_id: str) -> None: ...
    async def get_state(self, run_id: str) -> RunState: ...           # debug
```

### 5.4 LangGraphEngine (`engine/langgraph_engine.py`)

MVP implementation wrapping LangGraph `StateGraph`:

```python
class LangGraphEngine:
    def __init__(self, checkpointer: PostgresSaver, emitter: EventEmitter, router: ModelRouter,
                 registry: ToolRegistry, tracer: Tracer):
        ...

    def compile(self, spec: GraphSpec) -> ExecutionPlan:
        graph = Compiler(spec).build()                                 # §5.5
        return ExecutionPlan(compiled=graph, spec=spec)

    async def start(self, plan, inputs, run_id):
        config = {"configurable": {"thread_id": run_id}}
        await self._emit(run_id, "run.status_changed", {"status": "running"})
        await plan.compiled.ainvoke({"input": inputs, "nodes": {}, "meta": fresh_meta(run_id, spec)}, config)

    async def resume(self, run_id, decision):
        config = {"configurable": {"thread_id": run_id}}
        await plan.compiled.ainvoke(Command(resume=decision), config)  # LangGraph interrupt resume
```

Future engines (CrewAI, etc.) implement the same protocol `[SEAM]`.

### 5.5 Compiler (`engine/compiler.py`) — graph-spec → LangGraph `StateGraph`

- Build `StateGraph(RunState)` (§7.4). For each spec node, add a LangGraph node bound to the matching
  **executor** (§5.6).
- Edges: static → `add_edge`; `decision` → `add_conditional_edges` with Condition AST router (§7.3);
  `loop` → conditional back-edge with counter guard; `parallel` → fan-out + join node (§7.5);
  `human_approval` → node calling `interrupt()`.
- Attach `PostgresSaver` checkpointer; `thread_id = run_id`.

### 5.6 Node executors (`executors/`)

| Executor                | Responsibility                                                                                   |
| ----------------------- | ------------------------------------------------------------------------------------------------ |
| `TriggerExecutor`       | seed `state.input` from job inputs (validate vs `inputSchema`)                                   |
| `AgentExecutor`         | resolve agent snapshot from `resolved_spec` → run harness (§5.7); write `state.nodes[outputKey]` |
| `TeamExecutor`          | sequential or supervisor-routed members using **embedded `teamSnapshots`** (§7.6)                |
| `DecisionExecutor`      | evaluate Condition AST → return next handle id                                                   |
| `LoopExecutor`          | counter / while-condition via AST; enforce `maxIterations`                                       |
| `ParallelExecutor`      | fan-out branches; join per contract (§7.5)                                                       |
| `HumanApprovalExecutor` | build payload; `interrupt()`; on resume apply reviewer decision (§10.3)                          |
| `ToolExecutor`          | invoke registered tool with `inputMapping`; capture output/errors                                |

Each executor follows the same lifecycle: emit `step.started` → execute → checkpoint → emit `step.finished`.

### 5.7 Agent harness (`harness/agent_harness.py`)

Wraps LangGraph prebuilt `create_react_agent` + reliability layers (Doc 04 §3.6):

```python
class AgentHarness:
    def __init__(self, spec: AgentVersionSnapshot, router: ModelRouter, tools: list[Tool],
                 memory: RunScopedMemory, guardrails: Guardrails, tracer: Tracer): ...

    async def run(self, messages, state: RunState) -> AgentResult:
        # ReAct loop; enforce recursion/token/cost/time caps;
        # tool errors → feed back for self-correction (never crash graph);
        # OTel spans with traceId; return {content, tool_calls, usage}
```

### 5.8 Run-scoped checkpointed memory (`harness/memory.py`)

- **`memory_type=none`:** only messages passed explicitly from workflow state.
- **`memory_type=session`:** conversation history stored in **`RunState.meta.sessionMemory[nodeOrOutputKey]`**
  (keyed by node id or `outputKey`) and persisted via checkpoint after each agent turn. **Not** in
  `nodes[outputKey]._memory`.
- Memory is **run-scoped** (keyed by `run_id` / checkpoint thread); never shared across runs.
- On crash replay, memory messages restored from checkpoint — no re-fetch from external store.

### 5.9 ModelRouter (`router/model_router.py`)

Provider adapters (`OpenAIProvider`, `AnthropicProvider`, `OllamaProvider`) behind one `invoke(...)`;
retries/backoff + per-provider circuit breaker (§7.10); cost from price table (§7.12).

**`FakeModelProvider`** (`providers/fake_model.py`): test-only deterministic responses. Registered **only** when
`AIOS_ENABLE_FAKE_MODEL=true`. Never enabled in production compose. Unit/integration
tests for `ModelRouter` assert provider selection, retry/backoff, and circuit-breaker behavior using FakeModel.

### 5.10 Tool registry (`tools/`)

- `ToolRegistry.get(tool_id) -> Tool`
- MVP built-in: **`http_request`** (§12.3 SSRF-safe)
- `[SEAM]` `MCPToolClient` implementing same `Tool` interface (Phase 2)

### 5.11 Checkpointer, events, telemetry

- **`checkpoint/postgres_saver.py`:** `PostgresSaver` in schema `langgraph`, keyed by `thread_id = run_id`.
  **Runtime writes only `langgraph` tables** — never `app.*`.
- **`events/emitter.py`:** assigns **`sequence`** per run via Redis `INCR aios:run:seq:{runId}` **immediately
  before** `XADD`, wraps payload in `RunEventEnvelope`, `XADD aios:run:events`. API never assigns `sequence`.
- **`telemetry/tracer.py`:** OTel GenAI spans → Phoenix; every span carries `run_id`, `step_id`,
  `traceId` (from `RunState.meta.traceId`, propagated to all spans and linked in `run_steps` summaries).

### 5.12 Cancellation & recovery

- **`control/cancel_listener.py`:** subscribes to `aios:run:control` pub/sub; sets cancel flag on
  `{ runId, signal: "cancel" }`.
- Between nodes and between harness iterations, check cancel flag → raise `Canceled` → emit
  `run.status_changed(canceled)` + `run.finished(canceled)`.
- **`recovery/sweep.py`:** on boot + periodic `XAUTOCLAIM` on `aios:run:jobs` pending entries; redispatch
  with idempotent resume from checkpoint (§7.11).

---

## 6. Web (Next.js) LLD

- **Stores (Zustand):** `canvas.store` (nodes, edges, selection, validation, dirty/draft); `run.store` (per-run
  event state from socket + reconcile).
- **Data layer (TanStack Query):** `useAgents`, `useWorkflow`, `useStartRun`, `useApprovals`, etc.
- **Socket client (`lib/ws`):** one Socket.IO connection; `subscribeRun(runId)`; on reconnect re-subscribe +
  refetch `GET /runs/:id` + `/steps` (E19).
- **Schema-form (`lib/schema-form`):** JSON-Schema → react-hook-form (Doc 05 §10).
- **Avatars (`lib/avatars`):** DiceBear wrapper (Doc 05 §4.4).
- **Builder:** React Flow custom nodes/edges, palette, config panel, validation console.
- **A11y (`lib/a11y`):** focus traps in modals (approval, run dialog), `aria-live` for run status/progress,
  keyboard palette navigation, approval actions reachable via keyboard (§15.5).

---

## 7. Core Algorithms

### 7.1 Graph-spec validation (semantic; mirrored)

```
validate(spec):
  structural: JSON Schema check (envelope + each node.properties)
  exactly one trigger; BFS/DFS from trigger → every node reachable          # E11
  no dangling edges; edge endpoints exist; sourceHandle valid for node type
  decision: handles cover all conditions + default; conditions compile to valid AST
  loop: maxIterations present and > 0; whileExpression compiles to AST; body reachable
  parallel: branch count matches `branches[]`; each branch wired via `sourceHandle = branches[].id`; joinPolicy=all (only option MVP); failurePolicy=fail_fast (only option MVP)
  no cycles EXCEPT through a loop node (Tarjan SCC; each SCC must contain a loop)
  referenced agentId/teamId/toolId exist
  parallel outputKey collisions across branches → validation error
  size limits: node count / depth / payload (E18)
  → {valid, errors:[{nodeId?, field?, message}]}
```

### 7.2 Templating resolution (`{{path}}`)

Safe resolver: parse `{{ a.b[0].c }}` → read from evaluation context (`input`, `nodes`, `meta`); **no eval**,
no arbitrary code; missing path → explicit error. Helpers: `default`, `json` only.

### 7.3 Condition AST evaluation (deterministic)

Canonical AST (Doc 04 §3.4): exactly **leaf**, **`all`**, or **`any`** — no `kind`/`conditions`/`not`, no legacy
`expression` string conversion.

```python
def eval_condition(cond: Condition, ctx: EvalContext) -> bool:
    if "field" in cond:                                    # leaf
        left = resolve_path(ctx, cond["field"])
        return apply_op(cond["op"], left, cond.get("value"))
    if "all" in cond:
        return all(eval_condition(c, ctx) for c in cond["all"])
    if "any" in cond:
        return any(eval_condition(c, ctx) for c in cond["any"])
    raise InvalidConditionError(cond)
```

- **EvalContext** = `{ input, nodes, meta }` snapshot (not live DB).
- Decision router: evaluate conditions in order → first match wins; else `defaultHandle`.
- Loop `while` mode: evaluate same AST against context each iteration.

### 7.4 Canonical RunState schema & reducers

Cross-language contract uses **camelCase** JSON keys (Doc 04 §3.2):

```python
class RunMeta(TypedDict):
    runId: str
    workflowVersionId: str
    schemaVersion: str
    startedAt: str                         # ISO-8601
    steps: int
    tokens: dict                           # { prompt: int, completion: int, total: int }
    costUsd: float
    traceId: str
    loopCounters: dict[str, int]           # loop nodeId → iteration count
    sessionMemory: dict[str, Any]          # nodeId/outputKey → { messages: [...] }

class RunState(TypedDict):
    input: dict                            # trigger inputs (immutable after trigger node)
    nodes: dict[str, Any]                  # keyed by outputKey (default = node id)
    meta: RunMeta
```

- Each executor writes `nodes[outputKey]`. Session memory writes **`meta.sessionMemory[key]` only**.
- LangGraph channel reducers merge concurrent branch writes.
- **Parallel join merge:** each branch writes distinct keys; validation rejects overlapping `outputKey` across
  sibling branches. Join node waits for all branches then passes merged `nodes` forward.

### 7.5 Parallel fan-out / join contract

```
Parallel node P with branches [{ id, label }, ...]:
  1. Outgoing edges use sourceHandle = branches[].id to branch entry nodes
  2. ParallelExecutor creates child step records (runtime events) with parent_step_id
  3. LangGraph fan-out invokes branch subgraphs concurrently
  4. Join node J (joinNodeId, joinPolicy=all) blocks until all branches terminal:
       - all succeeded → proceed with merged nodes
       - any failed → fail_fast cancels siblings, fails run (E8)
  5. Branch partial state merged via reducers; key collision → TerminalError
```

Locked MVP: `joinPolicy=all`, `failurePolicy=fail_fast` only — no `failurePolicy=all` in v1.

### 7.6 Team snapshot resolution & execution

At run start (API), each `team` node receives embedded snapshot in `resolvedSpec.teamSnapshots` (**no
`teamVersionId` — teams are not versioned**):

```json
{
  "teamId": "t_1",
  "mode": "sequential",
  "members": [
    { "agentVersionId": "av_pm_3", "role": "pm", "order": 1 },
    { "agentVersionId": "av_arch_2", "role": "architect", "order": 2 }
  ],
  "supervisorAgentVersionId": "av_sup_1"
}
```

- **Sequential mode:** execute members in `order`; each member's output appended to team result array.
- **Dynamic (supervisor) mode:** supervisor agent (from `supervisorConfig.agentRef`, also snapshot-resolved)
  picks next member or `finish`; bounded by `maxTurns`; failed member retry per agent guardrails.

### 7.7 Checkpoint commit, replay & idempotency boundaries

**When checkpoint commits:**

| Point                                   | Checkpoint contents                                        | Events emitted                             |
| --------------------------------------- | ---------------------------------------------------------- | ------------------------------------------ |
| After trigger                           | `input`, empty `nodes`, `meta`                             | `step.finished`                            |
| After side-effect-free nodes (decision) | updated `nodes`, `meta`                                    | `step.finished`                            |
| After LLM agent turn completes          | full harness messages + output in `nodes`                  | `step.finished`                            |
| After tool with external IO             | tool result recorded in `nodes` + `meta.tool_fingerprints` | `step.finished`                            |
| Before HITL interrupt                   | payload + `awaiting` marker in checkpoint                  | `approval.requested`, `run.status_changed` |
| On cancel/budget halt                   | terminal marker                                            | `run.finished`                             |

**Replay after crash (E1/E20):**

- LangGraph resumes from last checkpoint via `thread_id = run_id`.
- **Nodes whose `step.finished` already emitted** are NOT re-executed — LangGraph replays recorded channel values.
- **Idempotency boundary for LLM calls:** once `step.finished` emitted for an agent step, replay must not
  re-invoke the model. Compiler wraps executors with `IdempotentExecutor` guard: if checkpoint contains
  `nodes[outputKey]` for this node attempt → skip execution, return cached output.
- **Idempotency boundary for tools with side effects:**
  - Read-only tools (HTTP GET): may re-execute on replay if checkpoint incomplete (before `step.finished`).
  - Mutating tools: executor records `meta.tool_fingerprints[{nodeId, attempt}] = hash(inputs)` in checkpoint
    before emitting `step.finished`; replay sees fingerprint → skip re-execution, reuse recorded output.
  - If tool succeeded externally but crash before checkpoint → at-most-once external effect accepted; run
    may fail on reconcile rather than double-apply (documented operational tradeoff).

**API idempotency (separate layer):**

- `POST /runs` dedup by `Idempotency-Key`.
- Projector dedup by `(run_id, sequence_no)`.
- `POST /approvals/:id/decision` dedup by `(approval_id, decision_hash)`.

### 7.8 Guardrail / budget accounting

Per run, accumulate `meta.steps`, `meta.tokens`, `meta.costUsd`, elapsed wall time. Before each step and
after each model call, compare to caps (defaults ~50 steps / 100k tokens / $2 / 10 min). On breach →
`HALTED_BUDGET` (E5/E6).

### 7.9 Retry + circuit breaker

Per model/tool call: exponential backoff + jitter up to `retry_max`; per-provider circuit breaker (E4).
Terminal failure → step `failed`, surfaced.

### 7.10 Recovery sweep (crash resilience)

```
on boot / every SWEEP_INTERVAL_MS:
  pending = XAUTOCLAIM(stream=aios:run:jobs, group=runtime-workers, min_idle=IDLE_MS)
  for entry in pending:
    if run already terminal in checkpoint: ack + skip
    else: dispatch(entry)    # IdempotentExecutor + LangGraph resume
  stale = query runs with status=running where RunLeaseService.isHeld(runId) is null/expired (Redis)
  for run in stale: reclaim if no active worker heartbeat
```

### 7.11 Cost computation

`cost = promptTokens * price_in + completionTokens * price_out` from per-model price table; Ollama = 0.
Rolled into step events; API subscriber aggregates to `runs.total_cost_usd`.

---

## 8. Redis Protocol & Event Envelopes (exact)

### 8.1 Streams & channels

| Name                   | Type    | Direction     | Consumer group                            |
| ---------------------- | ------- | ------------- | ----------------------------------------- |
| `aios:run:jobs`        | Stream  | API → Runtime | `runtime-workers`                         |
| `aios:run:events`      | Stream  | Runtime → API | `api-consumers`                           |
| `aios:run:events:dlq`  | Stream  | API internal  | manual replay                             |
| `aios:run:control`     | Pub/Sub | API → Runtime | n/a (broadcast)                           |
| `aios:run:seq:{runId}` | String  | Runtime       | INCR assigns event `sequence` before XADD |

### 8.2 Job envelope (`RunJobEnvelope`)

Redis: `XADD aios:run:jobs * payload=<json>`

```json
{
  "schemaVersion": "1.0",
  "jobId": "019bbf7a-5c01-7d63-9ab7-a7fa83d4a991",
  "type": "start",
  "runId": "r_01H...",
  "workflowVersionId": "wv_01H...",
  "resolvedSpec": {
    "schemaVersion": "1.0",
    "meta": { "name": "..." },
    "nodes": [],
    "edges": [],
    "agentPins": {},
    "teamSnapshots": {}
  },
  "inputs": { "feature_request": "..." },
  "decision": null,
  "traceId": "tr_01H...",
  "enqueuedAt": "2026-07-22T00:00:00.000Z"
}
```

- **`type=start`:** `resolvedSpec` + `inputs` required.
- **`type=resume`:** `decision` required (see §10.3).
- **`type=cancel`:** only `runId` required; also publish to `aios:run:control`.
- **No `secretsRef` in jobs** — workers resolve provider credentials from env/deployment secret store at invocation
  time (§12.1).

### 8.3 Event envelope (`RunEventEnvelope`)

Redis: `XADD aios:run:events * payload=<json>`

```json
{
  "schemaVersion": "1.0",
  "eventId": "019bbf7a-5c01-7d63-9ab7-a7fa83d4a992",
  "runId": "r_01H...",
  "sequence": 42,
  "type": "step.finished",
  "occurredAt": "2026-07-22T00:01:00.000Z",
  "traceId": "tr_01H...",
  "workerId": "runtime-pod-abc",
  "data": {
    "stepId": "rs_01H...",
    "status": "succeeded",
    "output": { "summary": "..." },
    "tokens": 1200,
    "costUsd": 0.0024,
    "latencyMs": 3400
  }
}
```

`eventId` is a runtime-generated UUIDv7 stored directly as `event_inbox.id`. Wire field **`sequence`** maps
to DB column **`sequence_no`** in `event_inbox`. Runtime assigns via INCR; API never reassigns.

**Event types & `data` shapes:**

| type                 | data                                                             |
| -------------------- | ---------------------------------------------------------------- |
| `run.status_changed` | `{ status, previousStatus? }` — WS maps to `run.status` (§4.8)   |
| `step.started`       | `{ stepId, nodeId, nodeType, name, input }`                      |
| `step.progress`      | `{ stepId, delta }`                                              |
| `step.finished`      | `{ stepId, status, output, tokens, costUsd, latencyMs, error? }` |
| `approval.requested` | `{ approvalId, stepId, title, payload, editableSchema }`         |
| `run.finished`       | `{ status, totalTokens, totalCostUsd, durationMs, error? }`      |

All payloads are redacted (§12.2) before serialization. Full IO in Phoenix linked by `traceId`.

---

## 9. State Machines

### 9.1 Run status

```mermaid
stateDiagram-v2
  [*] --> queued
  queued --> running
  queued --> canceled
  running --> awaiting_approval
  awaiting_approval --> running
  running --> completed
  running --> failed
  running --> canceled
  running --> halted_budget
  completed --> [*]
  failed --> [*]
  canceled --> [*]
  halted_budget --> [*]
```

- Transitions **guarded** and **idempotent** (E14). Illegal transition → projector logs + DLQ, no DB corruption.

### 9.2 Step status

`pending → running → succeeded | failed | skipped | awaiting_approval | canceled`

### 9.3 HITL approval flow (approve / edit / reject)

```mermaid
stateDiagram-v2
  [*] --> pending: approval.requested
  pending --> approved: action=approve
  pending --> edited: action=edit
  pending --> rejected: action=reject
  approved --> [*]
  edited --> [*]
  rejected --> [*]
```

**Runtime path:**

1. `HumanApprovalExecutor` builds `payload` from upstream `nodes` + templating → `interrupt({ payload })`.
2. Checkpoint + emit `approval.requested` + `run.status_changed(awaiting_approval)` + **ack job** (release worker).
3. Reviewer `POST /approvals/:id/decision`:

| action    | API                                     | Resume payload                             |
| --------- | --------------------------------------- | ------------------------------------------ |
| `approve` | `approval_requests.status=approved`     | `{ action: "approve" }`                    |
| `edit`    | `status=edited`, store `edited_payload` | `{ action: "edit", editedPayload: {...} }` |
| `reject`  | `status=rejected`                       | `{ action: "reject" }`                     |

4. API enqueues `RunJobEnvelope(type=resume)` via outbox.
5. Worker resumes LangGraph thread; executor routes: approve/edit → downstream `approved` handle; reject →
   `rejected` handle (may fail run or take failure branch per graph topology).

**Race handling (E14):** `ApprovalsService.decide` uses optimistic lock on `approval_requests.status=pending`;
duplicate or late decisions return 409. Projector ignores duplicate `approval.requested` for same `stepId`.

### 9.4 Cancellation

1. `POST /runs/:id/cancel` → API sets intent, publishes `{ runId, signal: "cancel" }` on `aios:run:control`,
   enqueues `type=cancel` job.
2. Worker sets cancel flag; between nodes checks flag → `Canceled`.
3. Emit `run.status_changed(canceled)` + `run.finished(canceled)`; release lease.
4. If already terminal → no-op (idempotent).

---

## 10. Code-Level Sequences

### 10.1 Node execution (runtime)

```mermaid
sequenceDiagram
  participant E as LangGraphEngine
  participant X as NodeExecutor
  participant H as AgentHarness
  participant CK as PostgresSaver
  participant EV as EventEmitter
  participant PH as Phoenix
  E->>X: invoke(node, state)
  X->>EV: step.started (sequence via INCR)
  X->>H: run (if agent)
  H->>PH: span(traceId)
  H-->>X: AgentResult
  X->>X: update nodes + meta guardrails
  X->>CK: checkpoint(state)
  X->>EV: step.finished
  X-->>E: state delta
```

### 10.2 Authority split (runtime never writes app DB)

```mermaid
sequenceDiagram
  participant R as Runtime
  participant LG as langgraph schema
  participant Redis as aios:run:events
  participant API as API Projector
  participant APP as app schema
  R->>LG: checkpoint write
  R->>Redis: XADD event envelope
  API->>Redis: XREADGROUP
  API->>APP: INSERT/UPDATE runs, run_steps, approval_requests
  Note over R,APP: Runtime NEVER touches app schema
```

### 10.3 HITL interrupt/resume

```mermaid
sequenceDiagram
  participant X as HumanApprovalExecutor
  participant CK as PostgresSaver
  participant EV as EventEmitter
  participant API as API
  participant W as Worker
  X->>CK: checkpoint(awaiting)
  X->>EV: approval.requested + run.status_changed
  X->>X: interrupt() + ack job
  API->>API: projector inserts approval_requests
  Note over API: Reviewer decides
  API->>API: outbox enqueue resume job
  W->>W: claim resume job
  W->>CK: load checkpoint
  W->>X: resume with decision
  X->>EV: step.finished + run.status_changed(running)
```

---

## 11. Concurrency & Consistency

- **Stateless workers**; at-least-once job delivery + idempotent executors/projector.
- **Execution truth:** `langgraph` checkpoints (runtime). **Query truth for UI/API:** `app.runs` / `run_steps`
  (projections). Reconcile on reconnect via REST.
- **Optimistic concurrency** on version saves (409 on conflict, E10).
- **Ordering:** per-run events strictly ordered by `sequence`; cross-run order irrelevant.
- **Lease:** at most one active worker per running run; heartbeat extends Redis lease (no app DB mirror).

---

## 12. Security (low-level)

### 12.1 Secret injection

Workers resolve provider credentials from env/deployment secret store at model/tool invocation time. Secrets
never appear in `resolvedSpec`, jobs, checkpoints, or events (NFR-SE-1). Jobs do **not** carry `secretsRef`.

### 12.2 Redaction (`telemetry/redaction.py` + API log middleware)

Deny-list keys scrubbed before log/span/event export: `authorization`, `api_key`, `apiKey`, `password`, `secret`,
`token`, `cookie`, `x-api-key`, provider message content over 4KB (truncate + `[REDACTED]`). Applied in runtime
emitter and API projector before WS forward.

### 12.3 SSRF-safe HTTP tool (`tools/http_request.py`)

Built-in `http_request` tool enforces:

- Allowlist schemes: `http`, `https` only.
- Block: private/reserved IP ranges (10/8, 172.16/12, 192.168/16, 127/8, 169.254/16, ::1, link-local),
  localhost hostnames, cloud metadata IPs (169.254.169.254).
- DNS resolve then check IP (prevent DNS rebinding).
- Max response bytes (default 1MB); timeout (default 30s).
- No credential forwarding from workflow state unless explicit header mapping with secret ref.

### 12.4 Trace IDs

- `meta.traceId` assigned at run creation (API); propagated through job payload, `RunState.meta`, and every
  `RunEventEnvelope.traceId`.
- Propagated: all OTel spans, every event envelope, stored on `runs` / `run_steps` summary columns for deep-link
  from UI to Phoenix trace viewer.

### 12.5 AuthN/Z `[SEAM]`

Bearer/API-key + `workspace_id` scoping (Phase 2, Doc 04 §9). MVP trusted local.

---

## 13. Configuration & Environment

| Variable                                    | Purpose                                                      |
| ------------------------------------------- | ------------------------------------------------------------ |
| `DATABASE_URL`                              | Postgres (`app` + `langgraph` schemas)                       |
| `REDIS_URL`                                 | Streams, pub/sub, sequence counters                          |
| `PHOENIX_COLLECTOR_URL`                     | OTel export                                                  |
| `OPENAI_API_KEY` / `ANTHROPIC_API_KEY`      | Provider keys                                                |
| `OLLAMA_BASE_URL`                           | Local models                                                 |
| `WORKER_CONSUMER_NAME`                      | Redis consumer id (hostname)                                 |
| `AIOS_ENABLE_FAKE_MODEL`                    | Enable FakeModelProvider in runtime (test only; default off) |
| `LEASE_TTL_MS` / `HEARTBEAT_INTERVAL_MS`    | Per-run lease                                                |
| `QUEUED_STALE_MS` / `RECONCILE_INTERVAL_MS` | Stale run reconciliation                                     |
| `GUARDRAIL_*`                               | Default step/token/cost/time caps                            |

Compose wires services; scale via `docker compose up --scale runtime=N`.

---

## 14. Error Handling Taxonomy (fail loud)

| Layer                        | Type                           | Becomes                              |
| ---------------------------- | ------------------------------ | ------------------------------------ |
| API validation               | `ValidationError`              | 422 `problem+json`                   |
| API not found / conflict     | `NotFound` / `VersionConflict` | 404 / 409                            |
| Approval race                | `ApprovalAlreadyDecided`       | 409                                  |
| Projector illegal transition | `IllegalTransitionError`       | DLQ + alert                          |
| Runtime retryable            | `RetryableError`               | unacked job; XAUTOCLAIM              |
| Runtime terminal             | `TerminalError`                | step/run failed + event              |
| Tool error                   | `ToolError`                    | agent self-correction or step failed |
| Cancel                       | `Canceled`                     | run canceled                         |

Global filters guarantee **no swallowed errors** (NFR-RE-2).

---

## 15. Testing Strategy

### 15.1 Unit

| Target                          | Assertions                                                |
| ------------------------------- | --------------------------------------------------------- |
| GraphValidatorService           | all §7.1 rules; AST compilation                           |
| Condition AST eval              | all ops, `all`/`any` composites, leaf nodes               |
| Templating                      | paths, helpers, missing path errors                       |
| RunState reducers               | parallel merge, collision detection                       |
| Guardrails                      | cap breach → HALTED_BUDGET                                |
| Redaction                       | deny-list keys stripped                                   |
| SSRF HTTP tool                  | blocks private IPs, metadata, file://                     |
| ModelRouter + FakeModelProvider | provider selection, retry/backoff, circuit breaker (§5.9) |
| IdempotentExecutor              | skip re-exec when checkpoint present                      |

### 15.2 Contract / parity

- Golden fixtures: same graph-spec + envelopes validated by TS (Ajv) + Pydantic; codegen drift fails CI.
- Redis envelope snapshots: `packages/shared/fixtures/golden/redis/*.json`.

### 15.3 Integration — Nest modules

- WorkspacesModule bootstrap creates default workspace + seeds.
- RunsModule: `job_outbox` tx → dispatcher XADD; idempotent `POST /runs`.
- RealtimeModule: inbox consumer → projector → subscriber totals → WS emit (mock gateway).
- HitlModule: decision → resume outbox enqueue.
- **No cross-module repository test:** verify TeamsService cannot inject AgentRepository.

### 15.4 Integration — Redis & runtime

- Job consume → execute → event `sequence` monotonic per run (runtime INCR only).
- **Duplicate events:** replay same `(runId, sequence)` → projector no-op, single DB row.
- **Out-of-order events:** sequence 3 before sequence 2 → buffer then apply; gap timeout → DLQ.
- **Approval races:** concurrent `decide` → one 200, one 409.
- **Crash mid-node:** kill worker after LLM, before `step.finished` → XAUTOCLAIM → resume without duplicate LLM
  (if checkpoint complete) or re-run read-only path only.
- **All eight node executors:** trigger, agent, team, decision, loop, parallel, human_approval, tool — each in
  isolation + chained SDLC fixture.
- **Consumer groups:** pending reclaim, XACK idempotency.

### 15.5 E2E & a11y

- Playwright: build 3-agent workflow → run → live monitor → approve/reject/edit paths.
- axe-core on: workflow canvas, run monitor, approvals inbox/detail (WCAG 2.1 AA critical/serious = 0).
- Keyboard: tab through approval actions; live region announces run status changes.

---

## 16. Traceability (module → requirement)

| Module/Algorithm                                  | Requirement                    |
| ------------------------------------------------- | ------------------------------ |
| GraphValidatorService (§7.1)                      | FR-WD-6, NFR-RE-2              |
| OrchestrationEngine + LangGraphEngine (§5.3–5.4)  | FR-OR-1, FR-OR-8               |
| Compiler + 8 executors (§5.5–5.6)                 | FR-OR-1/3, FR-WD-2             |
| AgentHarness + RunScopedMemory (§5.7–5.8)         | FR-AD-*, FR-OR-4               |
| Checkpoint + replay boundaries (§7.7)             | FR-OR-2, NFR-RE-1, E20         |
| JobOutbox + RunEventsInbox + Projector (§4.5–4.6) | FR-CC-4, FR-OB-2, E2           |
| RunLease + reconcileStaleRuns (§4.7)              | NFR-RE-1, E1                   |
| HITL flow (§9.3)                                  | FR-HL-1..4, E14                |
| Guardrails (§7.8)                                 | NFR-SA-2, E5/E6                |
| ModelRouter (§5.9)                                | FR-CC-1, FR-OR-6               |
| Schema-form + a11y (§6, §15.5)                    | FR-WD-3, NFR-IC-*              |
| Workspaces bootstrap (§4.2)                       | Doc 03 §5.1, multi-tenant seam |

---

## 17. Locked Decisions Summary (v1.1 — no open questions)

| ID     | Decision                                                                                                                                                            |
| ------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| LLD-1  | Python worker = **custom asyncio Redis Streams consumer** (`XREADGROUP`, `XACK`, `XAUTOCLAIM`)                                                                      |
| LLD-2  | Cross-language types = **schema-first JSON Schema codegen** (TS + Pydantic from `packages/shared/schema`)                                                           |
| LLD-3  | Orchestration = **`OrchestrationEngine` protocol**; MVP = **`LangGraphEngine`** only                                                                                |
| LLD-4  | RunState = **`{ input, nodes, meta }`** with exact camelCase `meta`; conditions = **leaf/all/any AST**; parallel = **branch `sourceHandle` + all-join + fail_fast** |
| LLD-5  | Team nodes use **`teamSnapshots` in `resolvedSpec`** at run start (teams not versioned)                                                                             |
| LLD-6  | Memory = **`meta.sessionMemory`** only; run-scoped, checkpoint-persisted (`memory_type=session`)                                                                    |
| LLD-7  | API = **`job_outbox` transactional outbox**; **inbox projector** with `(runId, sequence)` idempotency + DLQ; runtime assigns `sequence`                             |
| LLD-8  | **Runtime never writes `app` schema**; API owns all projections and denorm via module-local subscribers                                                             |
| LLD-9  | **Per-run Redis lease + heartbeat** (no app DB lease columns); stale reconciler checks Redis                                                                        |
| LLD-10 | Checkpoint replay defines **LLM/tool idempotency boundaries** (§7.7)                                                                                                |

_This document is approved for implementation. `[SEAM]` items are explicit future extensions, not blockers._
