# AI Agent Operating System (AIOS) — Research & Landscape Analysis

| Field                   | Value                                                                                          |
| ----------------------- | ---------------------------------------------------------------------------------------------- |
| Status                  | **Historical research — superseded for MVP decisions**                                         |
| Current source of truth | [design/01-requirements-and-scope.md](design/01-requirements-and-scope.md) **v1.1 (Approved)** |
| Last updated            | 2026-07-22                                                                                     |

> **How to use this document.** Sections 1–7 preserve **2026 landscape research** (competitors, standards,
> gap analysis) that remains useful for context and Phase 2 planning. **Sections 8+ record decision history:**
> items marked **~~superseded~~** were research-time conclusions replaced by locked MVP decisions in Doc 01.
> Do not treat this file as the implementation spec.

---

## 1. Executive Summary

- The vision (a "Kubernetes for AI agents" / control plane that unifies design, deployment,
  governance, monitoring, and evolution of multi-agent systems) is **directionally correct and
  timely**, but it is **no longer a blank space**. Several early open-source projects launched a
  "control plane / agent OS" in 2026 (Keviq Core, Orloj, GAIA, Musematic, Rivet agentOS).
- The market is **fragmented by layer**, not by use case — which validates the core philosophy of
  building a _generic_ platform:
  - **Frameworks** (LangGraph, CrewAI, AutoGen/AG2, OpenAI Agents SDK) = agent reasoning.
  - **Visual builders** (Flowise, Langflow, Dify, n8n) = low/no-code composition.
  - **Observability/Eval** (LangSmith, Langfuse, Arize Phoenix, Braintrust, Helicone) = monitoring.
  - **Durable execution** (Temporal) = reliability primitive.
  - **Protocols** (MCP, A2A, ARD) = interoperability standards, now Linux Foundation-governed.
  - **Governance/Identity** (CSA AIGF, OWASP Agentic Top 10, RFC 8693, SPIFFE/WIMSE) = security.
- **No single product credibly unifies all 13 proposed modules today.** The opportunity is real,
  but the winning move is to be an **integration/control layer that is framework-, model-, and
  observability-agnostic** and standards-native (MCP + A2A), rather than re-implementing every layer.

**Current MVP posture (locked — see Doc 01):** Ship six capability areas (Agent Designer, Workflow
Designer, Team Builder/Supervisor, Orchestration, HITL, Observability) on a generic platform with SDLC as a
**clone-on-demand, data-only** example template.

---

## 2. Does this already exist? (Direct competitor scan)

### 2.1 Emerging "Agent OS / Control Plane" projects (closest to our vision)

These validate the concept but are all early-stage and partial:

- **Keviq Core** — "the missing control plane between your agent framework and your organization."
  Bring-your-own agent reasoning; provides task→run→step lifecycle, artifact provenance, HITL
  approvals, workspace RBAC, audit trail, Prometheus+Grafana. 15 Python/FastAPI microservices,
  Postgres-per-service, outbox + Redis Streams. Self-host via Docker Compose / K8s.
- **Orloj** — declarative YAML full stack (agents, tools, models, memory, schedules, webhooks,
  approvals, policies, workers, traces, metrics). Kubernetes-CRD-style with `orlojd`/`orlojworker`/
  `orlojctl` + web console. Reconcile/schedule model mirrors Kubernetes controllers.
- **GAIA** — "The Kubernetes for AI Agents" (Go). Deterministic DAG execution, deny-by-default
  policy engine, native A2A + MCP protocol adapters, centralized LLM proxy. Very early (single
  contributor).
- **Musematic** — "Agentic Mesh Platform." K8s-native control plane: identity, lifecycle, policy,
  orchestration, memory, eval, incident response, budget governance. Python control plane + Go
  satellite services. AGPL-3.0 (license matters for commercial use).
- **Rivet agentOS** — portable in-process OS for agents (WASM + V8 isolates), ~6ms cold starts,
  host tools with granular permissions. This is a _runtime/sandbox_ primitive, not a full platform.

**Takeaway:** The "control plane" framing is now a recognized category. Differentiation must come
from (a) genuinely unifying design→run→govern→observe→evolve in one product, (b) visual-first UX
(most competitors are YAML/CLI/microservice-heavy), and (c) standards-native interop.

### 2.2 Frameworks (the reasoning layer we should orchestrate, not replace)

- **LangGraph** — graph/state-machine, native checkpointing + time-travel debugging, first-class
  HITL, best observability (LangSmith). Production/audit standard. Python-first (limited TS).
  **Selected as MVP engine adapter (locked).**
- **CrewAI** — role-based crews, fastest prototyping, shipped a visual editor + enterprise tier
  (observability, scheduling, RBAC) in 2026.
- **AutoGen / AG2** — conversational multi-agent (debate/negotiate), AutoGen Studio low-code UI.
- **OpenAI Agents SDK** — lightweight agent loop; integrates with Temporal for durability.
- Dominant 2026 pattern: prototype in CrewAI → harden orchestration in LangGraph. Implies we should
  **support multiple engines behind a common abstraction** (matches "framework-agnostic" principle).

### 2.3 Visual builders (UX bar we must meet or beat)

- **Flowise** (~51k stars) — LangChain-native canvas, best for agent prototyping.
- **Langflow** (DataStax) — Python composable flows, can export flows as **MCP servers**.
- **Dify** (~106k stars) — LLMOps product: best-in-class RAG/knowledge management, prompt IDE,
  hosted app UIs, observability, multi-model.
- **n8n** (~182k stars) — general automation backbone, 400+ connectors, native AI/LangChain nodes,
  battle-tested retries/scheduling/logging. Strongest connector story by far.

**Takeaway:** Connectors + RAG + visual canvas are largely "solved" individually. Our Connector Hub
and Workflow Designer must be at least as good, or we should **embed/interoperate** (e.g., MCP, or
optional n8n/Dify integration) rather than rebuild 400 connectors from scratch.

### 2.4 Observability & Evaluation (should integrate, likely not rebuild)

- **LangSmith** — best for LangChain/LangGraph, per-seat pricing, some lock-in.
- **Langfuse** — open-source (MIT), self-hostable (Postgres + ClickHouse + Redis + S3),
  OpenTelemetry-native, framework-agnostic. Strong candidate at research time.
- **Arize Phoenix** — Apache-2.0, OTel-native, strong evals, scales to huge span volume.
  **Selected for MVP: OpenTelemetry GenAI → Arize Phoenix (locked).**
- **Braintrust** — evaluation-first with CI/CD deploy-gating (great for our Evaluation module).
- **Helicone** — proxy/gateway, cheapest, fast drop-in cost tracking.
- Emerging standard: **OpenTelemetry GenAI semantic conventions** — building on OTel means we can
  interoperate with all of the above instead of picking one.

### 2.5 Durable execution / reliability

- **Temporal** — durable execution (crash recovery, retries, long-running, HITL via signals). Great
  reliability primitive but not agent-aware (2MB payload cap, no streaming/memory/agent abstractions,
  DIY workers). LangGraph now markets a competing durable + Agent-Fleet + registry + no-code story.
- **Research-time question:** Temporal vs LangGraph Platform vs custom engine.
- **Locked for MVP:** LangGraph checkpointing + **custom asyncio worker** over **Redis Streams**;
  idempotent step keys and event projection for crash recovery without duplicate side effects (Doc 01).

---

## 3. Standards & Protocols (design these in from day one)

- **MCP (Model Context Protocol)** — Anthropic, now Linux Foundation. The de-facto standard for
  agent↔tool/data. Built into Claude, Cursor, VS Code, Windsurf + 50+ tools. HTTP transport mandates
  **OAuth 2.1**. Our Tools/Connector Hub should be **MCP-first** (Phase 2).
- **A2A (Agent-to-Agent) v1.0** — Google, now Linux Foundation (absorbed IBM ACP). 150+ orgs,
  integrated in Azure AI Foundry, Amazon Bedrock, LangGraph. **Agent Cards** at
  `/.well-known/agent-card.json` (name, version, interfaces, capabilities, skills, security, JWS
  signatures). JSON-RPC 2.0 over HTTPS/gRPC/REST + SSE streaming; multi-tenancy; signed cards.
  Our Agent Registry / cross-agent delegation should **speak A2A** (Phase 2).
- **ARD (Agentic Resource Discovery)** — registry/discovery spec: static `ai-catalog.json` manifests
  - searchable federated REST registries. Relevant to our Agent/Workflow Registry + Marketplace.
- **MCP inside agents, A2A between agents, ARD to discover them** is the emerging reference model.

---

## 4. Governance & Security landscape (enterprise table stakes)

- Treat each agent as a **non-human identity (NHI)** with its own verifiable identity — never shared
  keys or reused human sessions (OWASP NHI10; CSA AIGF; SPIFFE/SPIRE; IETF WIMSE draft).
- **Delegation via RFC 8693 (OAuth 2.0 Token Exchange)** with `act` / `may_act` claims — token carries
  agent + user identity; on-behalf-of semantics enforced at the identity layer.
- **Zero standing privilege**: short-lived (minute-scale) JIT credentials, retired at task completion.
- **ABAC + capability tokens** (Macaroons/Biscuit) over broad RBAC roles; deny-by-default; tool
  allow-lists; human approval for high-impact/irreversible actions (delete, send, run_code, IAM).
- Align to **OWASP Top 10 for Agentic Applications (ASI01–ASI10, Dec 2025)**, **NIST AI RMF**,
  **CSA AI Controls Matrix (AICM)**, **MAESTRO** threat modeling, **MITRE ATLAS**, **EU AI Act** audit.
- Circuit breakers, anomaly detection, PII/PHI detection + output filtering, structured audit logs.

**Takeaway:** Governance is a genuine differentiator vs. the framework/visual-builder crowd (most have
weak or no agent-identity story). This should be a first-class pillar, not bolted on — **Phase 2 for MVP**
(trusted local single workspace; secret injection only).

---

## 5. Gap Analysis — where the real opportunity is

| Proposed module           | Maturity of existing tools           | Build vs Integrate (recommendation)                           |
| ------------------------- | ------------------------------------ | ------------------------------------------------------------- |
| Agent Designer            | Medium (CrewAI/AutoGen studios)      | Build (our core UX)                                           |
| Workflow Designer         | High (Flowise/Langflow/n8n)          | Build canvas; consider node interop                           |
| Team Builder / Supervisor | Low (mostly code-level patterns)     | Build (differentiator) — **MVP core**                         |
| Orchestration Engine      | High primitives (Temporal/LangGraph) | Integrate substrate + build control plane — **LangGraph MVP** |
| Connector Hub             | Very high (n8n 400+, MCP)            | MCP-first + integrate, don't rebuild all — **Phase 2**        |
| Agent/Workflow Registry   | Emerging standards (ARD/A2A)         | Build, standards-native — **Phase 2**                         |
| Template Marketplace      | Low (nascent)                        | Build — **seed template MVP; marketplace Phase 3**            |
| Observability             | Very high (Langfuse/Phoenix/OTel)    | Integrate via OpenTelemetry — **Phoenix MVP**                 |
| Evaluation                | High (Braintrust/LangSmith)          | Integrate or build on eval primitives — **Phase 2**           |
| Governance                | Standards maturing, tools scarce     | Build — **Phase 2**                                           |
| Human-in-the-loop         | Medium (LangGraph/Temporal)          | Build UX on top of substrate — **MVP**                        |
| Deployment                | High (Docker/K8s/Helm)               | Build packaging — **Docker Compose MVP**                      |

**The defensible wedge:** a **visual-first, standards-native control plane** that unifies the
lifecycle (design → run → govern → observe → evolve) across _pluggable_ engines, models, connectors,
and observability backends — where competitors are single-layer, YAML/CLI-heavy, or use-case-specific.

---

## 6. Proposed layered architecture (reference model)

_Illustrates full vision; MVP implements the design layer + runtime core + observe/HITL — see Doc 01 phasing._

```mermaid
flowchart TB
  subgraph studio [Design Layer - Visual First]
    agentDesigner[Agent Designer]
    workflowDesigner[Workflow Designer]
    teamBuilder[Team Builder]
    marketplace[Template Marketplace]
  end
  subgraph controlPlane [Control Plane]
    registry[Agent + Workflow Registry]
    governance[Governance - RBAC ABAC Secrets Policy]
    connectorHub[Connector Hub - MCP first]
  end
  subgraph runtime [Runtime / Data Plane]
    orchestrator[Orchestration Engine - pluggable]
    supervisor[Supervisor - dynamic planning]
    memory[Memory - session vector shared org]
    knowledge[Knowledge - RAG]
  end
  subgraph engines [Pluggable Engine Adapters]
    langgraph[LangGraph]
    crewai[CrewAI]
    autogen[AutoGen]
    custom[Custom Runtime]
  end
  subgraph ops [Observe + Evolve]
    observability[Observability - OTel]
    evaluation[Evaluation - eval gates]
    hitl[Human in the Loop]
  end

  studio --> controlPlane
  controlPlane --> runtime
  runtime --> engines
  runtime --> ops
  connectorHub -->|MCP| runtime
  registry -->|A2A Agent Cards| runtime
```

Cross-cutting: MCP (tools), A2A (agent-to-agent), OpenTelemetry (traces), OAuth2.1/RFC 8693 (identity).

**MVP subset:** Agent Designer, Workflow Designer, Team Builder, Orchestration (LangGraph + asyncio worker),
HITL, Observability (OTel → Phoenix). Memory = run-scoped session in checkpoints only.

---

## 7. Candidate tech stacks (research options — decision locked)

### Option A — TypeScript-centric (visual-first, single language)

- Frontend: Next.js/React + React Flow (workflow canvas) + Tailwind/shadcn.
- Backend: NestJS (matches your backend guidelines) or Node/Fastify; Postgres + Prisma/TypeORM.
- Orchestration: custom TS engine or Temporal (TS SDK).
- Pros: one language, great canvas ecosystem. Cons: LangGraph/CrewAI are Python-first.

### Option B — Polyglot (Python runtime + TS frontend) — **SELECTED**

- Frontend: **Next.js/React + React Flow.**
- Control plane API: **NestJS (TS).**
- Agent runtime/workers: **Python (LangGraph)**, **custom asyncio worker**, **Redis Streams** job queue.
- Data: **PostgreSQL**, **Redis Streams**; observability store via **Arize Phoenix**.
- Observability: **OpenTelemetry GenAI → Arize Phoenix.**
- Pros: native access to the strongest agent frameworks. Cons: two languages, more ops.

### Option C — Go control plane + Python workers (max scale, K8s-native)

- Mirrors GAIA/Musematic. Highest performance + K8s CRD/operator model. Cons: highest complexity,
  slower iteration, smaller team velocity. **Deferred.**

---

## 8. Decision history

### 8a. Research-time open questions ~~(superseded)~~

These axes were explored during research. **All resolved in Doc 01 v1.1** — no open questions remain.

1. ~~Open-source licensing/business model~~ — out of scope for this doc.
2. ~~Build-vs-integrate per layer~~ — locked (see §8d).
3. ~~Primary users~~ — non-technical builders (P1); MVP personas P1, P2, basic P8.
4. ~~Deployment priority~~ — local-first, trusted single workspace, Docker Compose.
5. ~~MVP scope / flagship use case~~ — six capability areas; SDLC is data-only example, not product focus.
6. ~~Team size / languages~~ — polyglot Option B.

### 8b. Decisions locked (round 1) — partial, some ~~superseded~~

| Decision                                                                               | Status                                                             |
| -------------------------------------------------------------------------------------- | ------------------------------------------------------------------ |
| Primary user: non-technical, visual-first                                              | **Current**                                                        |
| Deployment: local-first, Docker Compose                                                | **Current**                                                        |
| Orchestration: adapter over engines; LangGraph MVP                                     | **Current**                                                        |
| MVP modules: Designer, Workflow, Orchestration+Supervisor, HITL, Observability         | **Current** (Team Builder now explicit FR-TB)                      |
| ~~Flagship use case: SDLC as product focus (PM→Architect→Backend→Frontend→QA→DevOps)~~ | **~~Superseded~~** → SDLC is clone-on-demand **data-only example** |
| Stack: polyglot TS frontend + Python runtime                                           | **Current** (NestJS + Next.js + LangGraph specified)               |

### 8c. Decisions locked (round 2) — partial, some ~~superseded~~

| Decision                                                                                                         | Status                                                                               |
| ---------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------ |
| LLM providers: hosted + local (Ollama) via model router                                                          | **Current**                                                                          |
| First engine adapter: LangGraph                                                                                  | **Current**                                                                          |
| ~~Observability: embed Langfuse via OTel~~                                                                       | **~~Superseded~~** → **Arize Phoenix** via OpenTelemetry                             |
| Workflow canvas nodes (MVP): Trigger, Agent, Team/Supervisor, Decision, Loop, Parallel, Human Approval, Tool/API | **Current**                                                                          |
| ~~Auto-instantiate SDLC on first launch~~                                                                        | **~~Superseded~~** → clone-on-demand template                                        |
| Conditions: AI-generated / CEL                                                                                   | **Deferred** — built-in/static only in MVP                                           |
| Tools                                                                                                            | **Safe built-in set only** in MVP                                                    |
| Memory                                                                                                           | **Run-scoped session**, checkpoint-persisted, **token-bounded**                      |
| Worker                                                                                                           | **Custom asyncio worker** + **Redis Streams** (not Temporal/Celery for MVP dispatch) |
| Workspace                                                                                                        | **Trusted local single workspace**                                                   |
| Testing                                                                                                          | **Deterministic fake-model** verification in CI (Doc 01 §20)                         |

### 8d. Current MVP decisions (authoritative summary)

**Source of truth:** [design/01-requirements-and-scope.md](design/01-requirements-and-scope.md) **v1.1 (Approved)**.

| Area                 | Locked decision                                                                                                                               |
| -------------------- | --------------------------------------------------------------------------------------------------------------------------------------------- |
| Product              | Generic AIOS platform                                                                                                                         |
| Example              | SDLC template — clone-on-demand, data-only                                                                                                    |
| MVP capabilities (6) | Agent Designer, Workflow Designer, Team Builder/Supervisor, Orchestration, HITL, Observability                                                |
| Stack                | Next.js + NestJS + Python/LangGraph                                                                                                           |
| Data                 | PostgreSQL + Redis Streams                                                                                                                    |
| Worker               | Custom asyncio worker                                                                                                                         |
| Observability        | OpenTelemetry GenAI → Arize Phoenix                                                                                                           |
| Workspace            | Trusted local single workspace                                                                                                                |
| Consumer             | Basic P8 included                                                                                                                             |
| Memory               | Run-scoped session in checkpoints, token-bounded                                                                                              |
| Conditions           | Built-in/static; AI-generated + CEL deferred                                                                                                  |
| Tools                | Safe built-in set only                                                                                                                        |
| HITL                 | Approve → approved edge; Edit → validate/merge → approved edge; Reject → rejected edge                                                        |
| Acceptance           | Usability (3-agent, <15 min) separate from golden (all 8 nodes); crash recovery; event idempotency; supervisor retry; consumer; fake-model CI |

---

## 9. Sources (2026)

Framework comparisons (LangGraph/CrewAI/AutoGen), visual builders (Flowise/Langflow/Dify/n8n),
control-plane projects (Keviq Core, Orloj, GAIA, Musematic, Rivet agentOS), observability
(LangSmith/Langfuse/Arize Phoenix/Braintrust/Helicone), durable execution (Temporal, LangGraph
Platform), protocols (MCP, A2A v1.0 @ Linux Foundation, ARD), and governance (OWASP Agentic Top 10,
CSA AIGF/AICM/ATF, NIST AI RMF, RFC 8693, SPIFFE/WIMSE). Full URLs captured during research session.
