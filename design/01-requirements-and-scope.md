# AIOS — Design Doc 1: Requirements & Scope

| Field     | Value                                                                                       |
| --------- | ------------------------------------------------------------------------------------------- |
| Document  | 01 — Requirements & Scope                                                                   |
| Project   | AI Agent Operating System (AIOS)                                                            |
| Status    | **v1.1 (Approved)**                                                                         |
| Depth     | Formal / thorough                                                                           |
| Standards | ISO/IEC/IEEE 29148 (requirements), ISO/IEC 25010:2023 (quality), MoSCoW, INVEST             |
| Related   | [AIOS_Research.md](../AIOS_Research.md) _(historical landscape; MVP decisions locked here)_ |
| Next doc  | 02 — System Architecture (HLD)                                                              |

> **PRODUCT FRAMING (read first).**
> AIOS is a **generic, domain-agnostic, visual platform for building and running AI-agent workflows**.
> The core product is the **visual workflow builder + orchestration runtime**; users define _their own_
> agents, teams, and workflows for _any_ domain. **SDLC is a bundled reference example (clone-on-demand,
> data-only template) used to demonstrate the platform — NOT the product focus.** No design may
> special-case SDLC; SDLC must be expressible purely as data (agents + a workflow graph) on top of the
> generic engine.

---

## 1. Purpose & How to Read This Document

This is the **production-ready MVP source of truth** for scope and requirements. It describes the full
platform vision and all stakeholders, then marks what is in the MVP vs later phases. Every later design
doc (Architecture, DB, API, UI, LLD) traces back to a requirement here.

## 2. Requirements Methodology (how we keep this "correct")

- **Requirement quality (ISO/IEC/IEEE 29148):** every requirement should be _necessary, implementation-free,
  unambiguous, consistent, complete, singular, feasible, traceable, and verifiable_.
- **Prioritization (MoSCoW):** each requirement is **M** (Must), **S** (Should), **C** (Could), or **W** (Won't-this-release).
- **User needs:** captured as **personas + Jobs-to-be-Done + user stories**. Stories follow **INVEST**
  (Independent, Negotiable, Valuable, Estimable, Small, Testable).
- **Acceptance criteria:** written in **Given / When / Then** form so they are directly testable.
- **Traceability:** IDs (`FR-*`, `NFR-*`, `US-*`, `AC-*`) link needs → requirements → design → tests.
  See **§20 Requirements Traceability & Testing**.
- **Altitude:** this doc stays at "what/why"; "how" lives in Architecture/LLD.

## 3. Product Vision

An **open-source, visual-first operating system for AI agents**: a control plane to design, run, observe,
and (progressively) govern ecosystems of agents. Users compose reusable **Agents**, **Teams**, and
**Workflows** on a canvas; a pluggable runtime executes them with human-in-the-loop and full observability.
**Framework-agnostic** (adapter layer, LangGraph first), **model-agnostic** (hosted + local), and
**standards-native** (MCP / A2A / OpenTelemetry — designed-for, phased in). Landscape context:
[AIOS_Research.md](../AIOS_Research.md) _(historical; superseded where this doc differs)_.

## 4. Guiding Architectural Principles

### 4.1 Platform vs. Example

```mermaid
flowchart TB
  subgraph platform [AIOS Generic Platform - THE PRODUCT]
    designer["Visual Workflow + Agent Designer"]
    runtime["Orchestration Runtime (pluggable)"]
    obs["Observability"]
    hitl["Human-in-the-loop"]
  end
  subgraph examples [Bundled Examples - DATA ONLY]
    sdlc["SDLC template (clone-on-demand)"]
    other["(future) Support, Finance, HR, ..."]
  end
  examples -->|agents + workflow graph JSON| platform
```

### 4.2 Developer vs. Operator Authority (from control-plane research)

Separate **capability** (what an agent _can_ do — owned by the builder/developer, in agent config) from
**deployment guardrails** (what an agent is _allowed_ to do here — budgets, approvals, data access, kill
switch — owned by operators, in a governance plane). The MVP builds the capability side; the governance
plane is a **designed-in seam** for Phase 2, so we never have to retrofit it into agent logic.

### 4.3 Framework-, Model-, and Standard-agnostic

Adapters for engines (LangGraph first), a model router (hosted + local), and MCP/A2A/OTel as the
interoperability substrate. Avoid lock-in; these are first-class seams even where features are phased.

## 5. Goals & Non-Goals

### 5.1 Goals (priority order)

- **G1 (core).** Non-technical user **visually builds an arbitrary multi-agent workflow from scratch**, no code.
- **G2 (core).** Execute any user-built workflow on a **pluggable runtime** (LangGraph first) with checkpointing.
- **G3.** Reusable, **versioned** building blocks: Agents, Teams, Workflows.
- **G4.** **Model-agnostic** router (OpenAI/Anthropic + Ollama).
- **G5.** First-class **Human-in-the-loop** with approve, edit, and reject semantics.
- **G6.** **Observability** of every run via OpenTelemetry → Arize Phoenix.
- **G7.** **Local-first** (`docker compose up`) in a **trusted local single workspace**.
- **G8 (demonstration).** Ship an **SDLC reference template** (data-only, clone-on-demand) proving the platform end-to-end.
- **G9 (ambition seam).** Architecture must not preclude governance, registry, connectors, eval, and multi-user — designed-in even if deferred.

### 5.2 Non-Goals (MVP)

- NG1. Not a new reasoning framework. NG2. Not hundreds of connectors. NG3. Not multi-tenant SaaS.
- NG4. Not full governance/identity. NG5. Not registry/marketplace. NG6. **No SDLC-specific hardcoding.**
- NG7. **No AI-generated conditions or CEL expression authoring** (deferred; MVP uses built-in/static conditions only).
- NG8. **No custom or user-supplied tools** beyond the safe built-in set.

## 6. Personas & Stakeholders

**Phasing philosophy:** all personas below are **first-class stakeholders** and the architecture must
accommodate them. What is phased is each persona's **dedicated feature set**, not the persona. For MVP we
deliver features for the two personas on the critical path (Builder, Reviewer) plus a **basic P8 Consumer**.

| ID  | Persona                                          | Category    | Job-to-be-Done                           | Key Needs                                         | MVP Role                   | Feature Phase           |
| --- | ------------------------------------------------ | ----------- | ---------------------------------------- | ------------------------------------------------- | -------------------------- | ----------------------- |
| P1  | Automation Builder (non-technical)               | Builder     | Build & run workflows visually           | Canvas, schema-forms, templates, run view         | PRIMARY                    | MVP                     |
| P2  | Domain Reviewer / Approver                       | Oversight   | Approve/edit HITL steps                  | Task context, approve/reject/edit, audit          | PRIMARY                    | MVP                     |
| P3  | Agent/Workflow Author (power user / AI engineer) | Builder/Dev | Author reusable agents/tools; API/SDK    | Versioning, testing, API/SDK                      | Uses same designer         | API/SDK: Phase 2        |
| P4  | Tool / Connector Developer                       | Developer   | Add tools/connectors (MCP)               | Tool SDK, MCP registration                        | Seam only                  | Phase 2 (Connector Hub) |
| P5  | Platform / Ops Operator                          | Operator    | Deploy, scale, set guardrails/budgets    | Deploy, policy, kill-switch, cost caps            | Local single-user          | Phase 2/3               |
| P6  | Security & Compliance Officer                    | Governance  | Enforce identity/policy/audit/compliance | RBAC/ABAC, agent identity, audit, compliance maps | Seam only                  | Phase 2/3               |
| P7  | Org / Workspace Admin                            | Governance  | Manage users, roles, secrets, orgs       | RBAC, secrets mgmt, org policy                    | Seam only                  | Phase 2/3               |
| P8  | End Consumer / Requester                         | End User    | Trigger workflows; consume outputs       | Trigger UI, status, results                       | **Basic (trigger + view)** | **MVP (basic)**         |
| P9  | Auditor / Viewer                                 | Oversight   | Read-only review + audit trail           | Read-only obs, audit export                       | Seam only                  | Phase 2/3               |
| P10 | OSS Contributor / Extension Dev                  | Ecosystem   | Extend engines/nodes/plugins             | Extension points, docs, plugin API                | Seam only                  | Phase 2/3               |

## 7. User Stories (representative; MVP personas)

Format: `US-<n>` — _As a <persona>, I want <capability>, so that <value>._ + Given/When/Then.

- **US-1 (P1, M):** As a Builder, I want to drag agent/logic nodes onto a canvas and connect them, so that I can compose a workflow without code.
  - _Given_ an empty canvas, _when_ I drag a Trigger and two Agent nodes and connect them, _then_ the graph persists and validates with no errors.
- **US-2 (P1, M):** As a Builder, I want a form (generated from the node's schema) to configure each node, so that I don't need to know the underlying spec.
  - _Given_ a selected Agent node, _when_ I open its panel, _then_ I see fields for role/goal/prompt/model/temperature with validation and defaults.
- **US-3 (P1, M):** As a Builder, I want to define an Agent's model as hosted or local, so that I can run offline or in the cloud.
  - _Given_ an Agent, _when_ I pick provider = Ollama and a local model, _then_ runs use the local model with no code change.
- **US-4 (P1, M):** As a Builder, I want to run my workflow and watch progress, so that I can see it work.
  - _Given_ a valid workflow, _when_ I click Run, _then_ I see per-node status update in real time.
- **US-5 (P2, M):** As a Reviewer, I want runs to pause at a Human Approval node and show me context, so that I can approve, edit, or reject.
  - _Given_ a run reaches Human Approval, _when_ I open it, _then_ I see the pending payload and can approve, edit, or reject; _then_ the run resumes or terminates per my decision.
- **US-6 (P1/P2, M):** As a user, I want a full trace of a finished run (timeline, logs, tool calls, cost, latency, errors), so that I can understand and debug it.
  - _Given_ a completed run, _when_ I open its trace, _then_ I see each step's IO, tokens/cost, latency, and any errors/retries.
- **US-7 (P1, M):** As a Builder, I want to clone the bundled SDLC template on demand, so that I can learn by example and customize it.
  - _Given_ Templates, _when_ I clone the SDLC workflow, _then_ it loads on the canvas, runs, and is editable — with no SDLC-specific engine code.
- **US-8 (P8, M):** As a Consumer, I want to trigger a published workflow and get the result, so that I can use it without building it.
  - _Given_ a runnable workflow, _when_ I submit inputs to its Trigger, _then_ I get a run I can watch and a final output.
- **US-9 (P1, M):** As a Builder, I want to define a Team with members and a Supervisor, so that work is delegated and retried automatically.
  - _Given_ a Team node, _when_ I assign ≥1 Agent members and a Supervisor policy, _then_ the team executes with delegation and retry visible in the run timeline.

## 8. Scope — Full Vision vs Phasing

| #   | Module                             |                MVP                |     Phase 2     |      Phase 3       |
| --- | ---------------------------------- | :-------------------------------: | :-------------: | :----------------: |
| 1   | Agent Designer                     |                Yes                |                 |                    |
| 2   | Workflow Designer (generic canvas) |                Yes                |                 |                    |
| 3   | Team Builder / Supervisor          |            Yes (core)             |     Expand      |                    |
| 4   | Orchestration Engine               |          Yes (LangGraph)          | +CrewAI/AutoGen |                    |
| 5   | Human-in-the-Loop                  |                Yes                |  Collaboration  |                    |
| 6   | Observability                      |    Yes (OTel → Arize Phoenix)     |                 |                    |
| 7   | Connector Hub (MCP-first)          |               Seam                |       Yes       |       Expand       |
| 8   | Memory & Knowledge (RAG)           | Run-scoped session (checkpointed) |  Vector/Shared  |     Org/Graph      |
| 9   | Agent/Workflow Registry            |               Seam                |       Yes       | A2A/ARD federation |
| 10  | Governance (identity/RBAC/policy)  |       Secret injection only       |       Yes       |   ABAC/RFC 8693    |
| 11  | Template Marketplace               |  Seed template (clone-on-demand)  |                 |        Yes         |
| 12  | Evaluation                         |               Seam                |       Yes       |      Gates/CI      |
| 13  | Deployment                         |          Docker Compose           |    Helm/K8s     |    Cloud/Hybrid    |

**MVP capability areas (six):** Agent Designer, Workflow Designer, Team Builder/Supervisor, Orchestration,
Human-in-the-Loop, Observability. All other modules are designed-in seams or Phase 2+.

## 9. Platform Capability Model (ambition / completeness check)

Validating our modules against the 2026 reference architecture (Agent Fabric, Tool Registry, Memory, Policy
Engine, Eval Pipeline) and the 5 control-plane capabilities (Identity, Policy, Observability, Lifecycle,
Audit). This confirms the vision is complete and shows where the MVP sits.

| Industry capability                      | AIOS module(s)                                          | MVP status               |
| ---------------------------------------- | ------------------------------------------------------- | ------------------------ |
| Agent Fabric (runtime + lifecycle)       | Orchestration Engine, Agent/Workflow versioning         | MVP (core)               |
| Tool Registry (versioned, permissioned)  | Connector Hub (MCP-first)                               | Seam (Phase 2)           |
| Memory Layer (continuity)                | Run-scoped session memory (checkpointed, token-bounded) | MVP (basic)              |
| Policy Engine (RBAC/guardrails-as-code)  | Governance                                              | Seam (Phase 2)           |
| Eval Pipeline (offline/shadow/canary)    | Evaluation                                              | Seam (Phase 2)           |
| Identity (per-agent NHI)                 | Governance                                              | Seam (Phase 2/3)         |
| Observability (OTel traces/cost)         | Observability (OTel → Arize Phoenix)                    | MVP (core)               |
| Lifecycle mgmt (version/rollback/revoke) | Registry + Designer versioning                          | Partial (versioning MVP) |
| Audit/Compliance (immutable records)     | Governance + Observability                              | Basic HITL audit (MVP)   |

## 10. Functional Requirements (MVP)

IDs `FR-<module>-<n>`; priority M/S/C/W.

### 10.1 Agent Designer (FR-AD)

- FR-AD-1 (M): CRUD + clone an Agent: name, role, goal, system prompt, model, temperature.
- FR-AD-2 (M): Configure model (provider + model id) via router (hosted/local).
- FR-AD-3 (M): Attach tools from the **safe built-in set only** (no custom/user-supplied tools in MVP).
- FR-AD-4 (M): Toggle **run-scoped session memory** per agent; memory is **persisted in checkpoints** and **token-bounded** (truncation/eviction policy enforced at runtime).
- FR-AD-5 (S): Retry strategy + simple guardrails (max tokens, timeout).
- FR-AD-6 (M): Immutable versioning + "current" pointer.
- FR-AD-7 (S): Inline validation; fail loud (never silently accept bad config).

### 10.2 Workflow Designer (FR-WD)

- FR-WD-1 (M): Drag-and-drop canvas; pan/zoom/select.
- FR-WD-2 (M): Nodes: **Trigger, Agent, Team/Supervisor, Decision, Loop, Parallel, Human Approval, Tool/API**.
- FR-WD-3 (M): **Schema-driven** node config (form + validation generated from a declared schema — single source of truth).
- FR-WD-4 (M): Typed edges; Decision nodes expose conditional handles using **built-in/static conditions only** (no AI-generated conditions, no CEL authoring — **W** for MVP).
- FR-WD-5 (M): Persist as a **versioned graph spec** (nodes+edges+properties), JSON-serializable.
- FR-WD-6 (M): Continuous validation (single reachable trigger, no dangling edges, required props) — fail loud pre-run.
- FR-WD-7 (M): Import/export workflow as JSON.
- FR-WD-8 (W): Authoring modes beyond the canvas (wizard, NL-to-graph) are **Won't-this-release**; MVP = **canvas only** (+ import/template-clone). Deferred to Phase 2.

### 10.3 Team Builder / Supervisor (FR-TB)

- FR-TB-1 (M): CRUD a **Team** entity: name, description, member list (references to Agent versions).
- FR-TB-2 (M): Assign a **Supervisor** policy to a Team node: delegate-to-member routing, max retries per member, validation rules.
- FR-TB-3 (M): Supervisor **dynamically selects** a team member based on node config and run context.
- FR-TB-4 (M): Supervisor **retries** a failed member invocation up to the configured retry limit before surfacing a terminal failure.
- FR-TB-5 (M): Team/Supervisor node appears on canvas; config is schema-driven like other nodes.
- FR-TB-6 (M): Run timeline shows delegation (member chosen), each attempt, and retry events.
- FR-TB-7 (S): Supervisor validates member output against a simple schema/check before accepting handoff.

### 10.4 Orchestration Engine (FR-OR)

- FR-OR-1 (M): Compile graph spec → executable **LangGraph** graph via adapter.
- FR-OR-2 (M): Execute with **checkpointing** (resumable); checkpoints persist run-scoped session memory.
- FR-OR-3 (M): Sequential, **Decision** (built-in/static conditions), **Loop** (max-iteration guard), **Parallel** flow.
- FR-OR-4 (M): Record each step (IO, status, timing, tokens, cost).
- FR-OR-5 (S): Retry per policy; surface terminal failures loudly.
- FR-OR-6 (C): Cancel a running workflow.
- FR-OR-7 (M): `OrchestrationEngine` interface (adapter pattern) for future engines.
- FR-OR-8 (M): **Custom asyncio worker** consumes run jobs from **Redis Streams**; at-least-once delivery with idempotent step execution.
- FR-OR-9 (M): **Event projection** from runtime events to UI/API state is **idempotent** (duplicate events do not double-count or duplicate side effects).

### 10.5 Human-in-the-Loop (FR-HL)

- FR-HL-1 (M): Human Approval node pauses the run and writes a checkpoint.
- FR-HL-2 (M): Real-time UI notification of "awaiting approval" with full pending context (payload, prior steps).
- FR-HL-3 (M): Reviewer actions — three mutually exclusive outcomes:
  - **Approve:** follow the **approved** edge; resume execution with the pending payload unchanged.
  - **Edit:** validate and merge reviewer edits into the pending payload; on success follow the **approved** edge and resume.
  - **Reject:** follow the **rejected** edge; run terminates or follows the rejection branch per graph wiring.
- FR-HL-4 (M): Resume from checkpoint with the effective payload (original or merged edits).
- FR-HL-5 (M): Record audit entry: actor, action (approve/edit/reject), timestamp, payload diff (for edit).
- FR-HL-6 (S): Rejected runs surface a clear terminal status and reason in the run view.

### 10.6 Observability (FR-OB)

- FR-OB-1 (M): Emit **OpenTelemetry GenAI** traces and metrics → **Arize Phoenix** (self-hosted in Docker Compose).
- FR-OB-2 (M): Run timeline. FR-OB-3 (M): Logs/reasoning + tool calls. FR-OB-4 (M): Tokens + cost.
- FR-OB-5 (M): Latency + errors/retries. FR-OB-6 (S): Execution graph status overlay.

### 10.7 Cross-cutting (FR-CC)

- FR-CC-1 (M): Model router (hosted + local). FR-CC-2 (M): Persist entities in **PostgreSQL**.
- FR-CC-3 (M): Secrets via env/secret config (no plaintext in DB, never logged). FR-CC-4 (M): WebSocket run updates.
- FR-CC-5 (S): Seed SDLC template (as data, clone-on-demand) on first run.
- FR-CC-6 (M): **Trusted local single workspace** — no multi-tenant isolation in MVP; authn/z is a Phase 2 seam.
- FR-CC-7 (M): **P8 Consumer**: trigger UI + run status + final output view for published/runnable workflows.
- FR-CC-8 (M): Side-effecting steps (tool calls, external writes) use **idempotency keys** so crash recovery does not duplicate effects.

## 11. Non-Functional Requirements (structured by ISO/IEC 25010:2023)

> **Prioritized MVP quality goals:** _Interaction capability (usability)_ and _Reliability_ are first-class
> investment areas; others are satisfied to baseline.

- **Functional suitability:** NFR-FS-1 (M) All 8 node types are composable and executable; a workflow using each runs to completion _(golden acceptance — AC-1)_. NFR-FS-2 (M) Safe built-in tools only; no arbitrary code execution.
- **Performance efficiency:** NFR-PE-1 (M) Canvas interactions < 100 ms. NFR-PE-2 (M) Run-start < 3 s (excl. model latency). NFR-PE-3 (M) Single trusted workspace, a few concurrent runs.
- **Compatibility:** NFR-CO-1 (M) Model-agnostic (OpenAI/Anthropic/Ollama). NFR-CO-2 (M) OTel-based telemetry exportable to Arize Phoenix and interoperable with other OTel backends. NFR-CO-3 (seam) MCP/A2A-ready contracts.
- **Interaction capability (usability/accessibility):** NFR-IC-1 (M) Non-technical user builds and runs a **3-agent sequential workflow** in < 15 min without docs _(usability acceptance — AC-U1; separate from all-8-node golden)_. NFR-IC-2 (S) Keyboard + basic WCAG-AA affordances on the canvas. NFR-IC-3 (M) Errors are human-readable and actionable.
- **Reliability:** NFR-RE-1 (M) Runs survive a runtime/worker restart via checkpointing (resume, not restart from scratch). NFR-RE-2 (M) No swallowed errors; every failure logged, surfaced, and marked if terminal. NFR-RE-3 (S) Loop nodes have hard-stop iteration caps. NFR-RE-4 (M) Crash recovery does **not duplicate side effects** (idempotent step keys + at-least-once event handling). NFR-RE-5 (M) Event projection to UI/API is idempotent under duplicate delivery.
- **Security:** NFR-SE-1 (M) Secrets never logged/stored plaintext; injected at runtime. NFR-SE-2 (M) Trusted single-workspace local deployment; authn/z is a Phase 2 seam. NFR-SE-3 (seam) Per-agent identity + policy plane designed-in, not retrofit.
- **Maintainability:** NFR-MA-1 (M) Backend follows project guidelines (module boundaries, no cross-module repositories, subscribers for denormalized counts, enums not magic strings, explicit error handling). NFR-MA-2 (M) Shared graph-spec contract is versioned and the single source of truth across UI/API/runtime.
- **Flexibility (portability/adaptability/scalability):** NFR-FL-1 (M) `docker compose up` on macOS/Linux. NFR-FL-2 (M) Local-first, internet assumed for hosted APIs; Ollama offline supported-not-required. NFR-FL-3 (M) New engines/tools/providers added via interfaces without core rewrites. NFR-FL-4 (seam) Stateless API + asyncio workers for later horizontal scale.
- **Safety:** NFR-SA-1 (M) High-impact/irreversible actions can be gated behind Human Approval. NFR-SA-2 (S) Runs have per-run guardrails (max steps/tokens/time) to bound cost and blast radius. NFR-SA-3 (M) MVP tools are from the safe built-in set only.

## 12. Constraints & Assumptions

- **C1 Stack:** Next.js (frontend) + NestJS (control-plane API) + Python/LangGraph (runtime).
- **C2 Data:** PostgreSQL (entities, checkpoints metadata) + Redis Streams (run job queue).
- **C3 Worker:** Custom asyncio worker (not Celery/Temporal for MVP job dispatch).
- **C4 Observability:** OpenTelemetry GenAI → Arize Phoenix (not Langfuse).
- **C5 Local-first** via Docker Compose; **trusted local single workspace**.
- **C6 LangGraph first** (adapter pattern for future engines).
- **C7 Solo / very small team → keep MVP tight**; ruthlessly defer non-core modules while preserving seams.
- **C8 Conditions:** Built-in/static only; AI-generated conditions and CEL deferred to Phase 2.
- **C9 Tools:** Safe built-in set only in MVP.

## 13. Acceptance Criteria (MVP)

### 13.1 Golden path — full node coverage

- **AC-1 (generic / golden):** _Given_ an empty canvas, _when_ a user builds a workflow using agents + **all 8 node types** and runs it, _then_ it executes end-to-end with no code. _(Validates NFR-FS-1; not the usability bar.)_

### 13.2 Usability path — builder onboarding

- **AC-U1 (usability):** _Given_ a first-time Builder with no docs, _when_ they compose a **3-agent sequential workflow** (Trigger → Agent → Agent → Agent) and run it, _then_ they complete build + run in **< 15 minutes**. _(Validates NFR-IC-1; separate from AC-1.)_

### 13.3 Reference example

- **AC-2 (example):** _Given_ Templates, _when_ the SDLC template is cloned and run, _then_ it completes — implemented purely as agents + a graph (no SDLC-specific engine code).

### 13.4 Team / Supervisor

- **AC-3:** _Given_ a team workflow with ≥1 member, _when_ it runs, _then_ the Supervisor delegates to a member and performs **≥1 retry** on a simulated member failure before succeeding or failing terminally.

### 13.5 Human-in-the-Loop

- **AC-4 (approve):** _Given_ a Human Approval node, _when_ a reviewer **approves**, _then_ the run follows the **approved** edge and resumes to completion.
- **AC-4b (edit):** _Given_ a Human Approval node with editable fields, _when_ a reviewer **edits** the payload and submits, _then_ edits are validated and merged, the run follows the **approved** edge, and the effective payload reflects the merge.
- **AC-4c (reject):** _Given_ a Human Approval node wired with a rejection branch, _when_ a reviewer **rejects**, _then_ the run follows the **rejected** edge and shows a terminal rejected status with reason.

### 13.6 Observability

- **AC-5:** _Given_ a completed run, _when_ the trace is opened, _then_ timeline, logs, tool calls, cost, latency, and errors are visible in the UI and corresponding spans exist in Arize Phoenix.

### 13.7 Deployment & models

- **AC-6:** _Given_ a clean machine, _when_ `docker compose up` runs, _then_ the whole system starts (Next.js, NestJS, Python worker, Postgres, Redis, Phoenix).
- **AC-7:** _Given_ an Ollama model configured on agents, _when_ the same workflow runs, _then_ it completes on the local model with no code change.

### 13.8 Reliability & idempotency

- **AC-8 (crash recovery):** _Given_ a run mid-execution with a side-effecting built-in tool step, _when_ the asyncio worker is killed and restarted, _then_ the run resumes from checkpoint and the side effect occurs **exactly once**.
- **AC-9 (event projection):** _Given_ duplicate runtime events delivered to the projection layer, _when_ they are processed, _then_ run/step status and counts in the UI/API match a single delivery (no double increment, no duplicate notifications).

### 13.9 Consumer (P8)

- **AC-10 (consumer):** _Given_ a runnable workflow exposed to consumers, _when_ P8 submits trigger inputs and watches the run, _then_ they receive run status updates and the final output without accessing the designer.

### 13.10 Deterministic verification (fake model)

- **AC-11 (fake model):** _Given_ the model router is configured to use the **deterministic fake model** (fixed responses per prompt hash, no network), _when_ AC-1 through AC-4c and AC-8 are executed in CI, _then_ outcomes are reproducible byte-for-byte (graph routing, checkpoint boundaries, HITL edge selection, retry counts).

## 14. Reference Example — SDLC Template (data-only, clone-on-demand)

Bundled to demonstrate the platform; based on the 7-phase SDLC mapped to specialized agents with **typed
handoffs** and a **human approval gate**. Expressed entirely as Agents + a Workflow graph — **no SDLC-specific
engine code**. Users **clone on demand** from Templates; it is not auto-instantiated or hard-wired.

```mermaid
flowchart LR
  trigger["Trigger: feature request"] --> pm["PM Agent: scope + acceptance criteria"]
  pm --> arch["Architect Agent: design doc + file targets"]
  arch --> dev["Developer Agent: implementation + diff"]
  dev --> qa["QA Agent: tests + coverage"]
  qa --> decision{"QA passed?"}
  decision -->|no| dev
  decision -->|yes| sec["Security Agent: review + audit"]
  sec --> approval["Human Approval: release sign-off"]
  approval --> devops["DevOps Agent: deploy + release notes"]
```

## 15. Out of Scope (MVP)

Connector Hub (beyond seam), full Memory/Knowledge (vector/RAG/org), Registry, Governance (beyond secret
injection), Marketplace, Evaluation, non-Docker deployment, AI-generated conditions, CEL authoring, custom
tools, multi-tenant workspaces. Each retains a design seam (see Architecture doc).

## 16. Risks & Dependencies

- R1 Non-technical UX vs. generic graph power → strong defaults, schema-forms, continuous validation, clone-on-demand example.
- R2 Polyglot API↔runtime boundary → one versioned graph-spec contract.
- R3 Local-model quality/latency → hosted option + deterministic fake model for CI.
- R4 Crowded "agent OS" category → differentiate on visual-first + generic + standards-native.
- R5 Scope creep toward "SDLC product" or premature governance build → enforce phasing + platform-vs-example principle.
- D1 Deps: LangGraph, Arize Phoenix, OpenTelemetry, Ollama, PostgreSQL, Redis, Next.js, NestJS.

## 17. Glossary

Agent, Team, Supervisor, Workflow, Run/RunStep, Engine adapter, Model router, HITL, **Graph spec** (serializable
workflow JSON: nodes+edges+properties; the shared contract), **Schema-driven node** (config form+validation from a
declared schema), **Governance plane** (operator-authority policy layer, Phase 2), **NHI** (non-human identity),
**Fake model** (deterministic test double keyed by prompt hash; no network), **Event projection** (runtime events →
UI/API read models), **Approved/rejected edge** (HITL routing labels on Human Approval node outputs).

## 18. Locked MVP Decisions

All items below are **approved** for MVP implementation. No open questions remain at this level; details live in
Architecture/LLD docs.

| Area          | Decision                                                                                                             |
| ------------- | -------------------------------------------------------------------------------------------------------------------- |
| Product       | Generic AIOS platform; SDLC = clone-on-demand, data-only example                                                     |
| MVP modules   | Six capability areas: Agent Designer, Workflow Designer, Team Builder/Supervisor, Orchestration, HITL, Observability |
| Stack         | Next.js + NestJS + Python/LangGraph                                                                                  |
| Data          | PostgreSQL + Redis Streams                                                                                           |
| Worker        | Custom asyncio worker                                                                                                |
| Observability | OpenTelemetry GenAI → Arize Phoenix                                                                                  |
| Workspace     | Trusted local single workspace                                                                                       |
| Consumer      | Basic P8 (trigger + status + output) included                                                                        |
| Memory        | Run-scoped session memory in checkpoints, token-bounded                                                              |
| Conditions    | Built-in/static only; AI-generated + CEL deferred                                                                    |
| Tools         | Safe built-in set only                                                                                               |
| HITL          | Approve → approved edge; Edit → validate/merge → approved edge; Reject → rejected edge                               |
| Testing       | Deterministic fake-model verification for CI (AC-11)                                                                 |
| Personas      | P1–P10 first-class; MVP features for P1, P2, basic P8                                                                |
| Authoring     | Canvas only (+ import/template-clone)                                                                                |
| Quality focus | Usability (AC-U1) + Reliability (crash recovery, idempotency)                                                        |

Doc 1 is **approved (v1.1)**. Proceeding to Doc 2 (System Architecture).

## 19. Sources

Requirements/quality standards (ISO/IEC/IEEE 29148, ISO/IEC 25010:2023, MoSCoW, INVEST); agent-platform
personas (Kagenti 10-persona model; developer-vs-operator authority); 2026 reference architectures
(Agent Fabric/Tool Registry/Memory/Policy/Eval; 5 control-plane capabilities: identity/policy/observability/
lifecycle/audit). Consolidated with [AIOS_Research.md](../AIOS_Research.md) _(historical landscape)_.

## 20. Requirements Traceability & Testing

### 20.1 Traceability matrix (MVP)

| Need / Story    | Requirement(s)                    | Acceptance test(s) | Verification mode                   |
| --------------- | --------------------------------- | ------------------ | ----------------------------------- |
| US-1, US-2      | FR-WD-1..7, FR-AD-1..2            | AC-U1, AC-1        | Manual + E2E                        |
| US-3            | FR-AD-2, FR-CC-1                  | AC-7               | Manual + integration                |
| US-4            | FR-CC-4, FR-OR-4                  | AC-U1              | E2E                                 |
| US-5            | FR-HL-1..6                        | AC-4, AC-4b, AC-4c | E2E (fake model)                    |
| US-6            | FR-OB-1..5                        | AC-5               | E2E + Phoenix query                 |
| US-7            | FR-CC-5                           | AC-2               | E2E                                 |
| US-8            | FR-CC-7                           | AC-10              | E2E                                 |
| US-9            | FR-TB-1..6                        | AC-3               | E2E (fake model + injected failure) |
| Reliability     | FR-OR-8..9, FR-CC-8, NFR-RE-1,4,5 | AC-8, AC-9         | Integration (kill worker)           |
| Usability       | NFR-IC-1                          | AC-U1              | Timed manual / E2E                  |
| Golden coverage | NFR-FS-1                          | AC-1               | E2E (fake model)                    |
| CI determinism  | AC-11                             | AC-11              | Automated CI only                   |

### 20.2 Deterministic fake-model verification

The **fake model** is a test double registered in the model router. It returns fixed text (and optional structured
JSON) derived from a hash of `(system prompt, user prompt, model id)` — no network calls, no temperature randomness.

**Used for:**

- CI execution of AC-1, AC-3, AC-4/4b/4c, AC-8 without API keys or Ollama.
- Regression tests for graph routing, Supervisor retry counts, HITL edge selection, and checkpoint boundaries.

**Contract:** Given identical graph spec + inputs + fake-model config, repeated runs produce identical RunStep
records (status, routing decisions, retry counts, HITL outcomes). Live-model smoke tests (AC-7, AC-2) remain
manual or nightly optional jobs.

### 20.3 Test layers

| Layer            | Scope                                                       | Examples                       |
| ---------------- | ----------------------------------------------------------- | ------------------------------ |
| Unit             | Graph validation, condition eval, payload merge (HITL edit) | FR-WD-6, FR-HL-3               |
| Integration      | Worker + Redis Streams + Postgres checkpoints + idempotency | AC-8, AC-9                     |
| E2E (fake model) | Full workflows through UI/API                               | AC-1, AC-3, AC-4 series, AC-11 |
| E2E (live model) | SDLC template, Ollama path                                  | AC-2, AC-7                     |
| Observability    | Span export to Phoenix                                      | AC-5                           |
