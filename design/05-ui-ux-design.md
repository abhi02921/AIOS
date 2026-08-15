# AIOS — Design Doc 5: UI/UX Design

| Field     | Value                                                                                                                                    |
| --------- | ---------------------------------------------------------------------------------------------------------------------------------------- |
| Document  | 05 — UI/UX Design                                                                                                                        |
| Project   | AI Agent Operating System (AIOS)                                                                                                         |
| Status    | v1.1 (Approved, corrected)                                                                                                               |
| Depth     | Formal / thorough (IA + screens + flows + wireframes)                                                                                    |
| Traces to | [01](01-requirements-and-scope.md), [02](02-system-architecture.md), [03](03-database-design.md), [04](04-api-and-integration-design.md) |
| Next doc  | 06 — Low-Level Design                                                                                                                    |

> Defines the product's **information architecture, screens, interaction patterns, and visual system**. The
> north star is **NFR-IC-1**: a non-technical user (P1) builds and runs a 3-agent workflow in **< 15 min
> without docs**. Every screen traces to a functional requirement and consumes a Doc-04 contract. `[SEAM]`
> marks a deferred/parked UI surface.

---

## 1. Purpose & Scope

- **In scope (MVP):** all screens needed for P1 (build + run), P2 (approve), and basic P8 (trigger + view):
  workflow builder canvas, agent/team editors, run monitor + history, approvals inbox, template gallery,
  tools/providers views, workflow JSON import/export, agent clone, and a minimal consumer trigger page.
- **Out of scope (seams only):** governance/RBAC admin, connector marketplace UI, evaluation dashboards,
  multi-workspace switching, collaboration/multiplayer editing. These modules are **omitted from nav** in MVP —
  no disabled placeholders or "coming soon" stubs.
- This doc specifies **behavior and layout**, not pixel-exact mockups; component-level props/state live in Doc 06.

## 2. UX Principles (traced to requirements)

| #    | Principle                                 | What it means                                                                       | Traces to           |
| ---- | ----------------------------------------- | ----------------------------------------------------------------------------------- | ------------------- |
| UX-1 | **Visual-first**                          | The canvas is the primary authoring surface; no code required.                      | G1, FR-WD-1         |
| UX-2 | **Progressive disclosure**                | Sensible defaults first; advanced options collapsed behind "Advanced".              | NFR-IC-1            |
| UX-3 | **Schema-driven forms**                   | Every config form is generated from a declared schema — one source of truth.        | FR-WD-3, Doc04 §3.5 |
| UX-4 | **Fail loud, guide the fix**              | Errors are human-readable, located on the offending node/field, and actionable.     | NFR-IC-3, NFR-RE-2  |
| UX-5 | **Live feedback**                         | Runs stream status in real time; the user always knows what's happening.            | FR-CC-4, FR-OB-*    |
| UX-6 | **Non-technical-first, power-user-ready** | P1 sees simple UI; P3 gets escape hatches (raw JSON, import/export) behind toggles. | Personas            |
| UX-7 | **Reversible & safe**                     | Undo/redo on canvas; versioned saves; destructive actions confirmed; HITL gates.    | NFR-RE-*, NFR-SA-1  |
| UX-8 | **Fast**                                  | Canvas interactions < 100 ms; optimistic UI where safe.                             | NFR-PE-1            |

## 3. Personas → UI Map

| Persona                             | Primary surfaces                                                                   | Not shown (MVP)                   |
| ----------------------------------- | ---------------------------------------------------------------------------------- | --------------------------------- |
| **P1 Automation Builder** (primary) | Dashboard, Template Gallery, **Workflow Builder**, Agent/Team editors, Run Monitor | Governance, Eval                  |
| **P2 Reviewer/Approver**            | **Approvals Inbox**, Approval Detail, Run Monitor (read)                           | Builder internals                 |
| **P8 Consumer** (basic)             | **Consumer Trigger** page, Run status/result                                       | Everything authoring              |
| P3–P7, P9, P10                      | No dedicated MVP surfaces                                                          | All dedicated features (Phase 2+) |

## 4. Design System & Visual Language

### 4.1 Aesthetic direction (modern & bold)

Target feel: a **modern, confident "command center"** — neither a bubbly toy nor a sterile enterprise grid.
Grounded in 2026 patterns: **bento-grid overviews**, **restrained glassmorphism** (subtle `backdrop-blur`, low
saturation over solid surfaces — never garish blobs), **typography-as-UI** (crisp type, 1px hairlines, high
contrast for a competent/trustworthy dev-tool feel), **gradient accents**, and **subtle motion**. Bento is used
for _overviews/showcases_ (Dashboard, Template gallery); **dense/uniform data stays tabular** (bento is
deliberately not forced onto data grids). See Sources (§19).

### 4.2 Stack

React (Next.js) + **Tailwind** + **shadcn/ui** (Radix) + **lucide** icons + **React Flow** (canvas) +
**Zustand** (canvas/UI state) + **TanStack Query** (server state) + **Framer Motion** (micro-interactions) +
**next-themes** (light/dark) + **DiceBear** (per-entity identity avatars).

### 4.3 Tokens

- **Color:** neutral base (zinc/slate) + a **vibrant brand gradient accent** (e.g. indigo → violet → fuchsia)
  used sparingly on primary actions, active nav, and hero surfaces. Semantic status: running=blue,
  success=emerald, failed=rose, awaiting=amber, skipped=zinc, canceled=slate. Meaning is **never color-only**
  (always icon + label).
- **Surfaces & depth:** `rounded-2xl` cards; soft layered shadows; 1px hairline borders; 3 elevations
  (surface / raised / overlay); optional **glass** on the top bar + overlays (subtle blur).
- **Type:** **Inter** (UI) + **Geist Mono / JetBrains Mono** (ids, tokens, cost, code). 4px spacing grid.
- **Per-entity accent:** each entity derives a stable accent from its avatar palette (§4.4) so its card, canvas
  node, and header feel cohesive.

### 4.4 Avatar & identity system (every entity gets a face)

Every **Workflow, Agent, Team, Template, and Tool** renders a **deterministic generated avatar** — no uploads,
instantly recognizable, identical everywhere (card, canvas node, nav row, header, run timeline).

- **Library:** **DiceBear** (MIT, 35+ artist styles, deterministic seed → SVG). Rendered **client-side via the
  npm package** (no API rate limits / external calls); a self-hostable HTTP API is a `[SEAM]`.
- **Seed = entity `id`** (stable across renames). **Per-type style** for instant type-recognition:
  Agents=`bottts` (robot personas — on-theme for AI), Workflows=`shapes`, Teams=`rings`, Templates=`glass`,
  Tools=`icons` (all tunable).
- **Brand palette** applied via DiceBear color/background options so avatars share the product's gradient family.
- **Cross-runtime parity:** the web client renders avatars via the DiceBear npm package. Server-side or Python
  runtimes that need the same visual identity should use a DiceBear-compatible renderer with the same seed and
  style options; **byte-identical SVG output across runtimes is not guaranteed in MVP**.
- **Sizes:** 20 (inline/timeline), 28 (nav/list), 40 (canvas node), 64 (entity header).
- **[ALT]** **Boring Avatars** for a minimal, pure-gradient geometric look if we later want fewer, cleaner styles.

### 4.5 Card system

- **Entity card:** avatar (top-left) + name + type badge + short description + meta row (version, last-run,
  status pill) + hover **lift + accent ring**; the whole card is a link, with a `⋯` actions menu.
- **Bento overview (Dashboard):** 12-col CSS grid, asymmetric tiles sized by importance (hero "Recent runs"
  spans wide; "Pending approvals", "Quick start", "Your agents/workflows" as smaller tiles); uniform 16–20px
  gutters.
- **Dense lists (Runs, version history):** clean **tables** (sticky header, status pill, mono metrics) — not bento.

### 4.6 Component inventory

shadcn base (Button, Input, Select, Combobox, Slider, Switch, Tabs, Dialog, Sheet/Drawer, Tooltip, Toast,
Table, Badge/StatusPill, Skeleton, Breadcrumbs, EmptyState, CodeBlock) + **agent-UX components**:
**MetricCard/StatsGrid** (run KPIs + sparkline), **Timeline** (run steps / audit), **StreamingIndicator** (live
token/tool activity), **CommandPalette** (⌘K), **ConfirmDialog**. Each of the 8 node types has a distinct icon +
accent; run states reuse the semantic palette so a node looks identical on the builder and the run monitor.

### 4.7 Motion & micro-interactions (subtle)

Framer Motion: list/card **stagger-in**, card **hover lift**, node **pulse** while running, **shimmer** on
streaming steps, smooth drawer/sheet transitions, animated edge "flow" along the active path. Always respect
`prefers-reduced-motion` (see §14.1).

### 4.8 Agent-UX patterns adopted (2026)

Modern agent interfaces live or die on **transparency + control**. We adopt: **proactive status** (always show
what the agent is doing now), **tool-use disclosure** (surface each tool call + result), **planning visibility**
(the workflow graph _is_ the visible plan), **confidence signaling** (visually flag low-confidence / needs-review
steps — e.g. hatched vs solid), and **structured error recovery** (explain _why_ it failed + offer the fix,
never a bare retry). These shape the Run Monitor (S5), node states, and HITL (S8).

## 5. Information Architecture & Navigation

Persistent **left nav** (icon + label) + top bar inside the **app shell**. All authenticated authoring/monitoring
routes live under `/`; the consumer trigger is the sole **standalone** route.

**Route map:**

```mermaid
flowchart TD
  dash["Dashboard /"]
  dash --> tmpl["Templates /templates"]
  dash --> wf["Workflows /workflows"]
  wf --> builder["Builder /workflows/:id/edit"]
  wf --> runs["Runs /runs (+ /runs/:id)"]
  dash --> agents["Agents /agents (+ /agents/:id)"]
  dash --> teams["Teams /teams (+ /teams/:id)"]
  dash --> approvals["Approvals /approvals (+ /approvals/:id)"]
  dash --> tools["Tools /tools"]
  dash --> settings["Settings /settings (providers, about)"]
  consumer["Consumer trigger /run/:workflowId (standalone, no shell)"]
```

- **App shell** (`/` layout): left nav + top bar wrap every route **except** `/run/:workflowId`.
- **Top bar:** product mark, workspace label (single, `[SEAM]` switcher), global **Run** status chip, Cmd-K
  launcher, theme toggle, help.
- **Left nav order (MVP):** Dashboard, Templates, Workflows, Agents, Teams, Runs, Approvals (with pending
  badge), Tools, Settings. No entries for Governance, Registry, Eval, or other Phase 2 modules.
- **Consumer page** (`/run/:workflowId`) is intentionally **outside** the app shell — a minimal standalone
  surface for P8. It fetches the trigger form schema via the public **`GET /public/workflows/:workflowId/trigger-schema`**
  API (Doc 04) before rendering inputs.

## 6. App Shell / Global Layout

```text
+---------------------------------------------------------------+
| Top bar:  AIOS   [workspace]        run:idle   ⌘K  ☾  ?        |
+------+--------------------------------------------------------+
| Nav  |  Content area (route view)                             |
| ---- |                                                        |
| Home |   breadcrumbs                                          |
| Tmpl |   ------------------------------------------------     |
| Wkfl |   page header + primary actions                        |
| Agts |                                                        |
| Team |   page body (list / editor / canvas / monitor)         |
| Runs |                                                        |
| Appr●|                                                        |
| Tool |                                                        |
| Set  |                                                        |
+------+--------------------------------------------------------+
   Toasts (bottom-right)      Command palette (⌘K overlay)
```

- Entity rows/cards and detail headers render the generated **avatar** (§4.4); the top bar shows a workspace avatar + a user avatar `[SEAM]`.

## 7. Screen Catalog (overview)

| #   | Screen                        | Route                 | Persona | Key APIs (Doc 04)                                                                                 | Requirement      |
| --- | ----------------------------- | --------------------- | ------- | ------------------------------------------------------------------------------------------------- | ---------------- |
| S1  | Dashboard / Home              | `/`                   | P1      | runs, approvals (counts)                                                                          | onboarding       |
| S2  | Template Gallery + Detail     | `/templates`          | P1      | `GET /templates`, `POST /:id/instantiate`                                                         | FR-CC-5, US-7    |
| S3  | Workflows list                | `/workflows`          | P1      | `GET/POST /workflows`                                                                             | FR-WD-*          |
| S4  | **Workflow Builder (canvas)** | `/workflows/:id/edit` | P1      | workflows, versions, validate, import/export; agents/teams/tools/providers                        | FR-WD-1..7       |
| S5  | **Run Monitor (live)**        | `/runs/:id`           | P1/P2   | `GET /runs/:id`,`/steps`; WS `/runs`                                                              | FR-OR-5, FR-OB-* |
| S6  | Runs history                  | `/runs`               | P1      | `GET /runs`                                                                                       | FR-OB-2          |
| S7  | **Approvals Inbox**           | `/approvals`          | P2      | `GET /approvals?status=pending`                                                                   | FR-HL-1..2       |
| S8  | **Approval Detail**           | `/approvals/:id`      | P2      | `GET /approvals/:id`, `POST /:id/decision`                                                        | FR-HL-3..5       |
| S9  | Agent list + **Agent Editor** | `/agents(/:id)`       | P1/P3   | agents (+versions), tools, providers, clone                                                       | FR-AD-1..7       |
| S10 | Team Builder                  | `/teams(/:id)`        | P1      | teams, members                                                                                    | FR-OR-4          |
| S11 | Tools catalog                 | `/tools`              | P1      | `GET /tools`                                                                                      | FR-AD-3          |
| S12 | Settings / Providers          | `/settings`           | P1      | `GET /providers`                                                                                  | FR-CC-1          |
| S13 | Consumer Trigger              | `/run/:workflowId`    | P8      | `GET /public/workflows/:id/trigger-schema`, `POST /public/workflows/:id/trigger`, `GET /runs/:id` | US-8             |

> List screens (Workflows, Agents, Teams, Templates) use the **entity-card grid** (§4.5) with generated
> **avatars** (§4.4); Runs history uses a **table**.

## 8. Core Screens (detailed)

### S1 — Dashboard (bento overview)

First impression + launchpad; a **bento grid** (§4.5) with tiles sized by importance, stagger-animated in.

```text
+------------------------------------------------------------------+
| Good evening         [+ New workflow]     [Start from template]  |
+---------------------------+-------------------+------------------+
| RECENT RUNS (hero, wide)  | PENDING APPROVALS | QUICK START      |
|  ● SDLC   running  00:41  |  ● Release  r_123 |  ▷ New workflow  |
|  ✓ Blog   done     $0.03  |  ● Content  r_120 |  ◇ Templates     |
|  ✗ ETL    failed          |  [ 2 waiting ]    |  ◻ New agent     |
+---------------------------+-------------------+------------------+
| YOUR AGENTS (avatar rail) | YOUR WORKFLOWS (avatar cards)        |
|  (PM)(Arch)(QA) +5        |  [SDLC] [Blog] [ETL] ...             |
+---------------------------+-------------------+------------------+
```

- **Hero "Recent runs"** streams live status (reuses S5 event store). **Pending approvals** tile deep-links to
  S8 and mirrors the nav badge. **Quick start** exposes the two authoring entries.
- **Agents/Workflows rails** are avatar cards (§4.4/§4.5). Empty state → a bold "Start from template / from
  scratch" hero (onboarding, NFR-IC-1).

### S4 — Workflow Builder (the heart of the product)

Four regions; standard node-editor ergonomics.

```text
+-------------------------------------------------------------------------+
| Toolbar: [name▸] [Save] [Validate ✓] [Run ▷]  undo/redo  zoom  v3 ▾     |
|          [Import JSON] [Export JSON]                                    |
+---------+---------------------------------------------------+-----------+
| PALETTE |  CANVAS (React Flow)                              |  CONFIG   |
| Trigger |     [Trigger]───▶[PM agent]───▶[QA decision]      |  panel    |
| Agent   |                         │pass ─▶[Security]        |  (schema  |
| Team    |                         │fail ─▶[Dev]            |  form for |
| Decision|     minimap ◺                                     |  selected |
| Loop    |                                                   |  node)    |
| Parallel|                                                   |           |
| Approval|                                                   |  [Advanced|
| Tool    |                                                   |   ▾ JSON] |
+---------+---------------------------------------------------+-----------+
| Validation / Run console (collapsible): 2 issues ▸  |  live logs on run |
+-------------------------------------------------------------------------+
```

- **Palette (left):** draggable node types (the 8). Search + short descriptions. Drag onto canvas to create.
- **Canvas (center):** React Flow — pan/zoom, select/multiselect, connect handles, minimap, snap grid.
  Nodes show the entity **avatar** (agent/team) or type icon + label + status dot; Decision/Loop expose
  **labeled handles** (`pass`/`fail`, `iterate`/`exit`); Parallel exposes **one handle per branch** plus a
  visible **join** marker on the fan-in edge.
- **Config panel (right):** opens on node select; **schema-driven form** (§10). "Advanced" reveals raw JSON /
  templating for P3. Agent nodes show an inline **agent picker** (+ "edit agent" deep link).
- **Validation/Run console (bottom):** continuous validation (FR-WD-6) lists issues; clicking an issue
  **focuses + highlights** the offending node/field. On Run, this area streams live step logs.
- **Import / Export (FR-WD-7):**
  - **Export JSON:** downloads the current graph-spec envelope (`schemaVersion`, `meta`, `nodes`, `edges`) as a
    `.json` file from the toolbar `⋯` menu or toolbar button.
  - **Import JSON:** opens a file picker or paste dialog; validates client-side, then loads onto canvas (with
    confirm if replacing an existing graph). Invalid specs show RFC 7807-mapped errors (§13) before apply.
- **States:** node = idle / selected / invalid (red outline + badge) / running (pulsing blue) / success (green) /
  failed (red) / awaiting-approval (amber). Empty canvas → "Drag a Trigger to begin" or "Start from a template".
- **Save = version:** Save writes a new `workflow_version` (immutable, Doc 03 §7); a version dropdown lets the
  user view/restore prior versions. Validate calls `POST /workflows/:id/validate` (no save).

### S5 — Run Monitor (live)

Shows the same graph, now **animated by real events** (WS `/runs`, Doc 04 §5), plus a timeline. Step detail
surfaces data from the runtime **`RunState`** projection: `input` (trigger inputs), per-node outputs in
`nodes[outputKey]`, and run aggregates in `meta` (steps, tokens, cost, elapsed).

```text
+-------------------------------------------------------------------------+
| Run r_123 · workflow "SDLC" v3 · status: RUNNING ● · $0.04 · 00:41  [⛔] |
+-----------------------------+-------------------------------------------+
| GRAPH (status overlay)      |  TIMELINE (steps)                         |
|  [Trigger ✓]                |  ✓ Trigger        120ms                   |
|  [PM ✓]                     |  ✓ PM agent   1.2k tok  $0.01  2.1s       |
|  [Architect ●running]       |  ● Architect  … streaming …               |
|  [QA ▢]                     |  ▢ QA gate    pending                     |
+-----------------------------+-------------------------------------------+
| STEP DETAIL (drawer on click): input/output summary (RunState), tokens,  |
| cost, latency, tool calls, errors/retries   ·   [Open full trace ↗]     |
+-------------------------------------------------------------------------+
```

- **Live:** subscribe on mount (`subscribe {runId}`); apply events idempotently (§12). Node overlays + timeline
  update in place; `step.progress` deltas render in the step drawer and run console (streaming tokens/log lines).
- **Reconnect/reconcile (E19):** on socket drop, re-subscribe and re-fetch `GET /runs/:id` + `/steps` (DB is
  source of truth; events are the fast path).
- **Step detail:** compact IO summary from `run_steps` mapped to `RunState` paths; **"Open full trace"**
  deep-links to the observability backend (per Doc 02) for full raw payloads. Cost/latency/tokens per step and
  run totals from `meta`.
- **Controls:** Cancel (`POST /runs/:id/cancel`) with **ConfirmDialog**. If `awaiting_approval`, a banner links
  to the Approval Detail.
- Reused as a **read-only** view for P2/P8.

### S7/S8 — Approvals Inbox + Approval Detail (HITL)

```text
INBOX                                 DETAIL (ap_9)
+-------------------------------+     +-----------------------------------+
| Pending (2)                   |     | "Release sign-off" · run r_123    |
| ▸ Release sign-off  r_123 2m  |     | Instructions: review & approve    |
| ▸ Content review    r_120 1h  |     | Payload (read): { ...summary... } |
+-------------------------------+     | Editable fields (from schema):    |
                                      |  version: [1.2.0]  notes: [____]  |
                                      | Comment: [__________]             |
                                      | [Reject]        [Edit] [Approve]  |
                                      +-----------------------------------+
```

- Inbox = `GET /approvals?status=pending` (partial index, Doc 03 §14); live-inserts on `approval.requested`.
- Detail renders `payload` (read-only context) + an **editable form generated from `editableSchema`** (§10).
- **Decision semantics (FR-HL-3..4):**

| Action      | Meaning                               | API payload                                | Run behavior                                                                                     |
| ----------- | ------------------------------------- | ------------------------------------------ | ------------------------------------------------------------------------------------------------ |
| **Approve** | Accept payload as-is                  | `{action:"approve", comment?}`             | Resumes via `approved` handle; audit records approver + timestamp                                |
| **Reject**  | Decline; run takes reject path        | `{action:"reject", comment?}`              | Resumes via `rejected` handle; run may fail or follow reject branch                              |
| **Edit**    | Modify editable fields, then continue | `{action:"edit", editedPayload, comment?}` | Resumes with reviewer-edited payload injected into checkpoint; audit records edit + diff summary |

- **Confirmation UX:** **Reject** always opens a **ConfirmDialog** ("Reject this approval? The run will follow
  the rejected path."). **Edit** with unsaved field changes prompts "Save edits and continue?" before submit.
  **Approve** submits immediately when no editable fields were changed; if editable fields were touched but
  Approve is clicked, prompt "Approve with your edits?" and route as **Edit**.
- Audit line (who/when/action) shown after decision (FR-HL-5).

### S9 — Agent Editor

- Schema form: `role`, `goal`, `system_prompt`, **model** (provider + model combobox from `GET /providers`;
  Ollama lists local models), `temperature` (slider), `max_tokens`, **tools** (multi-select from `GET /tools`),
  **memory** (none/session switch), **guardrails** (max steps/tokens/timeout) + retry — collapsed under Advanced.
- **Clone (FR-AD-1):** entity-card `⋯` menu and editor header expose **Clone agent** → creates a new agent
  (new `id`, new seed avatar) copying the current version's config; opens the clone in the editor with a
  "(copy)" suffix on the name. Same pattern on the Agents list card menu.
- **Versioning:** "Save" creates an immutable `agent_version` + moves the `current` pointer; a version history
  list allows viewing/restoring (Doc 03 §7). Inline validation, fail-loud (FR-AD-7).
- **Test-run `[SEAM]`:** a "Try this agent" panel is deferred to Phase 2.

### S2 — Template Gallery + Detail

- Card grid (SDLC seed). Detail shows the workflow preview (read-only mini-canvas) + included agents. **"Use
  template"** → `POST /templates/:id/instantiate` (clone on demand, Doc 03 DQ3) → opens the new workflow in S4.

### S13 — Consumer Trigger (P8, standalone)

- **Standalone layout** at `/run/:workflowId` — no app shell, no nav.
- On load: `GET /public/workflows/:workflowId/trigger-schema` → returns `{ inputSchema, title?, description? }` from
  the workflow's Trigger node (public, read-only; no auth in MVP local mode).
- Renders title + a **form generated from `inputSchema`** → Submit =
  `POST /public/workflows/:workflowId/trigger` → shows a slim live status +
  final output (reuses S5 read-only internals over WS). Mobile-first layout (§14.2).

## 9. Canvas UX Deep-Dive

- **Create:** drag from palette or double-click canvas → node menu. **Connect:** drag from a source handle to a
  target handle; invalid connections rejected with a reason toast.
- **Edit:** single-select opens config; multi-select for move/delete/copy. **Keyboard:** Del, Cmd/Ctrl-C/V,
  Cmd/Ctrl-Z/Y (undo/redo), arrows nudge, Space-drag pan, Cmd/Ctrl-scroll zoom. Right-click context menu.
  See §14.1 for full canvas keyboard and screen-reader behavior.
- **Layout aids:** snap-to-grid, alignment guides, minimap, fit-to-view, optional **auto-layout** (dagre) button.
- **Validation surfacing:** invalid nodes get a red outline + count badge; the bottom console lists each issue
  with a "jump to" link (FR-WD-6, UX-4). Server validation errors include `nodeId` + `field` (§13).
- **Edges/handles:** Decision node renders one labeled handle per condition + a `default`; Loop shows
  `iterate`/`exit`; Parallel fans out with **explicit branch handles** (see §9.1). Edge labels show the
  condition summary.
- **Performance (NFR-PE-1):** memoized nodes, virtualized off-screen rendering, debounced autosave-to-draft;
  canvas state in Zustand (not React state) to avoid re-render storms. Large-graph guardrails per Doc 04 §3.4/E18.
- **Autosave vs Save:** local **draft** autosaves (so nothing is lost); explicit **Save** cuts an immutable version.

### 9.1 Parallel node — branch & join UI

When a **Parallel** node is selected, the config panel exposes:

- **Branches:** add/remove branch handles (minimum 2). Each branch gets a labeled outbound handle (`branch_1`,
  `branch_2`, …) and must connect to a distinct subgraph entry node.
- **Join visualization:** fan-in edges converge at a synthetic **join marker** (rendered on the canvas as a
  small diamond/badge on the merge point). The join waits per `joinPolicy: "all"` (locked default, Doc 04 §3.3).
- **Failure policy:** `fail_fast` (locked default) — UI shows an info tooltip: "If any branch fails, sibling
  branches are canceled."
- **Run monitor overlay:** each branch subgraph highlights independently; the join marker pulses until all
  branches complete, then the downstream node activates.

## 10. Schema-Driven Form System (the reusable engine)

Node config, agent config, HITL editable payloads, tool config, and the consumer trigger form are **all** the
same widget: a renderer that turns a **JSON Schema** (Doc 04 §3.5 — single source of truth) into a validated form.

| JSON Schema                   | Widget                                          |
| ----------------------------- | ----------------------------------------------- |
| `string`                      | text input (or textarea if `format: multiline`) |
| `string` + `enum`             | Select / Combobox                               |
| `number`/`integer` (+min/max) | number input or Slider                          |
| `boolean`                     | Switch                                          |
| `object`                      | grouped fieldset (collapsible)                  |
| `array`                       | repeatable rows (add/remove)                    |
| `$ref: agent/team/tool`       | entity picker (typeahead)                       |
| `format: secret`              | masked input (never echoes stored value)        |
| `format: template`            | text field + **variable picker** (`{{...}}`)    |

- **Variable picker paths** are rooted in **`RunState`**: `input.*`, `nodes.{outputKey}.*`, `meta.*` (Doc 06
  §7.4). Upstream node outputs populate the field list for condition authoring (§11).
- Validation errors map to fields inline; required + defaults come from the schema. No silently-dropped input
  (NFR-RE-2). This guarantees UI/API/runtime never drift (one schema drives form + DTO + Pydantic).

## 11. Condition / Expression Authoring UX (structured visual only)

Implements Doc 04 §3.2.1 for MVP. On a **Decision** node, each branch is authored via the **visual builder**
only — no AI generation, no CEL in MVP.

```text
Condition for handle "pass":
  [ QA result ▾ ] [ is ▾ ] [ true ▾ ]        + add rule (AND/OR)
```

- **Visual builder:** field picker (populated from upstream `RunState.nodes` via outputKey) → canonical
  operator (`eq`, `ne`, `gt`, `gte`, `lt`, `lte`, `contains`, `exists`, `in`) → value; compose with
  `all`/`any` groups. Stored as **deterministic structured JSON** (Doc 04 §3.4): **leaf**
  `{field, op, value?}` or composite `{all:[...]}` / `{any:[...]}` — evaluated at runtime (Doc 06 §7.3).
- **AI-assisted condition generation** `[SEAM]` (Phase 2): plain-English → generated structured condition.
- **CEL advanced mode** `[SEAM]` (Phase 2): raw CEL for P3 power users.
- **Fuzzy routing** isn't a condition — the user drops an **Agent/Supervisor** node instead (guidance tooltip).

## 12. Real-Time Feedback & State

- **Transport:** Socket.IO `/runs` namespace; join `run:{id}` room on `subscribe {runId}`.
- **Event envelope:** every server → client event carries **`eventId`** (unique) and **`sequence`** (monotonic
  per run). The client run store tracks `lastSequence` and **deduplicates** by `eventId` before applying.
- **Applied events:** `run.status`, `step.started`, `step.progress`, `step.finished`, `run.finished`,
  `run.error`, `approval.requested`. **`step.progress`** deltas (streaming tokens/log lines) are deduped and
  appended to the active step's streaming buffer in the step drawer and run console.
- **State flow:** deduped events → Zustand run store → node overlays, timeline, toasts, streaming indicators.
- **Global run chip** (top bar) reflects the most recent active run; clicking navigates to S5.
- **Notifications:** `approval.requested` raises a toast + increments the Approvals nav badge, even if the user
  isn't on the run page. `run.finished`/`run.error` toast with a link.
- **Authority & reconcile:** WS is the fast path; the REST/DB projection is source of truth. On reconnect,
  gap, or sequence mismatch, the client re-subscribes and **refetches** `GET /runs/:id` + `/steps`, then
  reconciles local state (DB wins on conflict — E19). Progress buffers are rebuilt from the latest step
  summaries on refetch.

## 13. Empty / Loading / Error / Notification States

- **Empty:** every list has a purposeful empty state with a primary CTA (e.g., Workflows → "Create" or "Start
  from template"; Approvals → "You're all caught up").
- **Loading:** skeletons for lists/cards; canvas shows a spinner then content; optimistic UI only for safe edits.
- **Error (UX-4) — RFC 7807 mapping:** API errors (`application/problem+json`, Doc 04 §2) render as human-readable
  messages with structured location:
  - **`errors[].nodeId`** → focus + highlight the canvas node; scroll into view.
  - **`errors[].field`** → focus the matching field in the config panel (schema path).
  - **`errors[].message`** → inline under the field and in the validation console.
  - Graph validation (`POST /workflows/:id/validate`) uses the same mapping; import JSON failures show the
    same pattern before the spec is applied.
  - Generic problems (404, 409, 500) show a toast or inline banner with `title` + `detail` and a retry/fix
    affordance. Never a blank screen or swallowed failure.
- **Confirm dialogs:** delete node/workflow, cancel-run, restore-version, reject-approval, import-replace-graph,
  and any destructive/irreversible action.

## 14. Accessibility, Responsive, i18n

### 14.1 Accessibility (NFR-IC-2)

- **Keyboard — canvas:** Tab cycles focusable nodes in DOM order; Enter selects/focuses config panel; Del
  deletes selected; Arrow keys nudge (Shift = 10px); Cmd/Ctrl-Z/Y undo/redo; Space+drag pans; Cmd/Ctrl+0
  fit-to-view; Escape deselects and returns focus to canvas container.
- **Keyboard — forms:** standard tab order; Enter submits when in a single-field context; visible focus rings
  on all interactive elements (WCAG-AA contrast in both themes).
- **Screen reader — canvas:** each node is a `role="group"` with `aria-label="{type}: {name}"`; selected state
  via `aria-selected`; invalid nodes expose `aria-invalid="true"` + `aria-describedby` linking to the validation
  message. Edges are decorative (ignored by SR); connectivity is conveyed via node config labels.
- **Focus management:** selecting a node moves focus to the config panel heading; closing config panel returns
  focus to the previously selected node; dialog open traps focus; dialog close restores prior focus.
- **Live regions:** run status changes and approval toasts use `aria-live="polite"`; streaming step progress
  uses `aria-live="off"` with periodic summary updates (every N tokens or on step finish) to avoid SR spam.
- **Status semantics:** icon + text label + color (never color alone).
- **Reduced motion:** when `prefers-reduced-motion: reduce`, disable stagger-in, hover lift, node pulse, edge
  flow animation, and shimmer; keep instant state transitions and functional focus indicators.

### 14.2 Responsive & mobile flows

- **Desktop-first** for authoring (S4 needs space). Tablet: builder is view/monitor-mostly.
- **Mobile — P2 reviewer (S7/S8):** Approvals Inbox and Detail are fully usable — stacked layout, swipe-friendly
  list, sticky action bar (Reject / Edit / Approve), large touch targets, comment field above actions.
- **Mobile — P8 consumer (S13):** single-column trigger form, full-width submit, slim run status card with
  progress indicator and final output; WS-driven live updates.
- **Mobile — run status (S5 read-only):** timeline-first layout (graph collapsed behind "Show graph" expander);
  step detail as bottom sheet.

### 14.3 i18n

- **i18n `[SEAM]`:** copy centralized for later localization; not translated in MVP.

## 15. Key User Journeys

```mermaid
flowchart LR
  subgraph J1 [J1 Build from scratch]
    a1["New workflow"] --> a2["Drag Trigger+Agents"] --> a3["Configure via forms"] --> a4["Validate"] --> a5["Run ▷"] --> a6["Watch S5"]
  end
  subgraph J2 [J2 Use SDLC template]
    b1["Templates"] --> b2["Use template (clone)"] --> b3["Opens in Builder"] --> b4["Run ▷"]
  end
  subgraph J3 [J3 Approve HITL]
    c1["Toast/badge: approval"] --> c2["Approval Detail"] --> c3["Approve/Reject/Edit"] --> c4["Run resumes"]
  end
```

- **J1** covers US-1..4; **J2** covers US-7; **J3** covers US-5; **S5** covers US-6; **S13** covers US-8.

### 15.1 NFR-IC-1 — measurable onboarding journey

**Goal:** P1 builds and runs a 3-agent workflow in **< 15 min without docs**.

| Step      | Surface      | Action                                               | Success signal                                   | Target       |
| --------- | ------------ | ---------------------------------------------------- | ------------------------------------------------ | ------------ |
| 1         | S1 Dashboard | Click "Start from template"                          | SDLC template detail opens                       | ≤ 30 s       |
| 2         | S2 Template  | "Use template" → S4                                  | Canvas loads with Trigger + 3+ agent nodes wired | ≤ 1 min      |
| 3         | S4 Builder   | Review graph, tweak one agent prompt via schema form | Validate passes (0 issues)                       | ≤ 5 min      |
| 4         | S4 Builder   | Click Run ▷                                          | Run created; redirect or panel opens S5          | ≤ 30 s       |
| 5         | S5 Monitor   | Watch live node overlays + timeline                  | All nodes reach terminal state                   | ≤ 5 min      |
| 6         | S5 Monitor   | Inspect step detail + final output                   | Output visible; no unhandled errors              | ≤ 2 min      |
| **Total** |              |                                                      | End-to-end without opening external docs         | **< 15 min** |

E2E test (Doc 06 §14) automates this path and asserts wall-clock under the budget.

## 16. Screen → API/WS Traceability (excerpt)

| Screen          | Reads                                                       | Writes                                                                        | Realtime                                                                      |
| --------------- | ----------------------------------------------------------- | ----------------------------------------------------------------------------- | ----------------------------------------------------------------------------- |
| S4 Builder      | agents/teams/tools/providers, workflow versions             | `POST /workflows/:id/versions`, `/validate`; import/export (client-side JSON) | —                                                                             |
| S5 Run Monitor  | `GET /runs/:id`,`/steps`                                    | `POST /runs/:id/cancel`                                                       | WS `/runs` (all run events incl. `step.progress`; `eventId`+`sequence` dedup) |
| S7/S8 Approvals | `GET /approvals`,`/:id`                                     | `POST /approvals/:id/decision`                                                | `approval.requested`                                                          |
| S9 Agent Editor | `GET /agents/:id`, providers, tools                         | `POST /agents/:id/versions`; clone via `POST /agents`                         | —                                                                             |
| S13 Consumer    | `GET /public/workflows/:id/trigger-schema`, `GET /runs/:id` | `POST /public/workflows/:id/trigger`                                          | WS (read-only)                                                                |

## 17. Frontend State & Tech Notes (kept light; detail → Doc 06)

- **Server state:** TanStack Query (cache + refetch + optimistic updates) over the REST API.
- **Canvas/UI state:** Zustand store (nodes, edges, selection, validation, draft) — isolated from server cache.
- **Realtime:** a single Socket.IO client; run store applies deduped events by `eventId`/`sequence`; reconcile
  on reconnect via REST refetch.
- **Forms:** react-hook-form + a JSON-Schema→form resolver (§10) with shared validation.
- **Routing:** Next.js app-router; **app shell layout wraps `/`** (all routes except `/run/:workflowId`);
  `/run/:workflowId` uses a **bare standalone layout** (no nav, no top bar).

## 18. Resolved Decisions

**Resolved (v1.1 corrections):**

- **Visual direction = modern & bold** (§4.1): bento-grid overviews, restrained glass, gradient accents,
  dev-tool typography, subtle Framer Motion.
- **Every entity has a generated avatar** (§4.4) — **DiceBear** (deterministic by `id`, client-side npm);
  cross-runtime byte parity **not guaranteed** in MVP.
- **Modern entity cards + bento Dashboard** (§4.5, S1); dense lists stay tabular.
- **MVP screen set = S1–S13 confirmed.**
- **Routes:** app shell at `/`; consumer trigger standalone at `/run/:workflowId`; public
  `GET /public/workflows/:workflowId/trigger-schema` + `POST /public/workflows/:workflowId/trigger` for P8.
- **RunState-aware UI:** variable picker and run monitor reference `input`, `nodes`, `meta`.
- **Conditions:** structured visual builder only in MVP; AI-assist and CEL deferred `[SEAM]`.
- **Parallel UI:** explicit branch add/remove + join marker (§9.1).
- **Import/export + agent clone:** workflow JSON import/export (FR-WD-7); agent clone (FR-AD-1).
- **Realtime:** `eventId` + `sequence` dedup; REST refetch on reconnect/gap; `step.progress` included.
- **Errors:** RFC 7807 `nodeId` + `field` mapping to canvas and config panel.
- **A11y:** keyboard canvas, focus management, aria-live, reduced motion (§14.1).
- **Nav:** no disabled placeholders for out-of-scope modules.
- **HITL:** approve / reject / edit semantics + confirmation UX (§8 S8).
- Left-nav app shell; 4-region builder; light+dark; ⌘K palette; schema-driven forms; run monitor = canvas
  overlay + timeline; consumer page standalone.

Doc 5 approved (v1.1, corrected). Proceeding to Doc 6 (Low-Level Design).

## 19. Sources (design research)

- [UI Design Trends 2026: Bento Grids, Glassmorphism](https://rajeshrnair.com/blog/design/ui-ux/ui-design-trends-2026-bento-grids-glassmorphism.html)
- [Designing Bento Grids That Actually Work (2026)](https://www.saasframe.io/blog/designing-bento-grids-that-actually-work-a-2026-practical-guide)
- [The State of SaaS UX Design 2026](https://laderalabs.io/blog/saas-ux-trends-2026)
- [Bento Grid Dashboard Design: Complete Guide 2026](https://www.orbix.studio/blogs/bento-grid-dashboard-design-aesthetics)
- [Agent UX: UI Design for AI Agents in 2026](https://fuselabcreative.com/ui-design-for-ai-agents/)
- [Boring Avatars (GitHub)](https://github.com/boringdesigners/boring-avatars/)
- [DiceBear (GitHub)](https://github.com/dicebear/dicebear/)
