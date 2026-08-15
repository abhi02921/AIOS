import json
from pathlib import Path

import pytest
from langgraph.checkpoint.memory import MemorySaver

from aios_runtime.config import Settings
from aios_runtime.engine.langgraph_engine import LangGraphEngine
from aios_runtime.errors import ProviderError
from aios_runtime.events.emitter import EventEmitter
from aios_runtime.executors.context import ExecutionContext
from aios_runtime.harness.guardrails import GuardrailLimits, GuardrailsEngine
from aios_runtime.lease import RunLeaseManager
from aios_runtime.models.contracts import (
    AgentVersionSnapshot,
    ApprovalDecision,
    GraphEdge,
    GraphMeta,
    GraphNode,
    GraphSpec,
    NodePosition,
    ResolvedSpec,
    TeamMemberSnapshot,
    TeamSnapshot,
    ToolSnapshot,
)
from aios_runtime.router.model_router import ModelRouter
from aios_runtime.tools.registry import ToolRegistry
from tests.fakes.redis import FakeRedis

GOLDEN_GRAPH = json.loads(
    (Path(__file__).resolve().parents[4] / "packages/shared/test/fixtures/all-nodes.graph.json").read_text()
)


def _resolved_spec() -> ResolvedSpec:
    graph = GraphSpec.model_validate(GOLDEN_GRAPH)
    fake_agent = AgentVersionSnapshot(
        agentId="019bbf7a-5c01-7d63-9ab7-a7fa83d4a901",
        agentVersionId="019bbf7a-5c01-7d63-9ab7-a7fa83d4a901",
        role="worker",
        goal="complete task",
        systemPrompt="You are a test agent.",
        modelProvider="fake",
        modelId="fake-1",
        memoryType="session",
    )
    return ResolvedSpec(
        graphSpec=graph,
        agentPins={
            fake_agent.agentId: fake_agent,
            "019bbf7a-5c01-7d63-9ab7-a7fa83d4a903": fake_agent.model_copy(
                update={"agentId": "019bbf7a-5c01-7d63-9ab7-a7fa83d4a903"}
            ),
        },
        teamSnapshots={
            "019bbf7a-5c01-7d63-9ab7-a7fa83d4a902": TeamSnapshot(
                teamId="019bbf7a-5c01-7d63-9ab7-a7fa83d4a902",
                name="Test Team",
                members=[
                    TeamMemberSnapshot(
                        agentId=fake_agent.agentId,
                        agentVersionId=fake_agent.agentVersionId,
                        roleInTeam="worker",
                        position=1,
                    )
                ],
            )
        },
        toolSnapshots={
            "json_transform": ToolSnapshot(
                toolId="json_transform",
                key="json_transform",
                kind="builtin",
                config={"source": {"value": 1}, "template": {"value": "$.value"}},
            )
        },
    )


def _context(settings: Settings, redis: FakeRedis) -> ExecutionContext:
    limits = GuardrailLimits(
        max_steps=settings.guardrail_max_steps,
        max_tokens=settings.guardrail_max_tokens,
        max_cost_usd=settings.guardrail_max_cost_usd,
        max_seconds=settings.guardrail_max_seconds,
    )
    return ExecutionContext(
        resolved_spec=_resolved_spec(),
        emitter=EventEmitter(redis, settings, "test-worker"),  # type: ignore[arg-type]
        router=ModelRouter(settings),
        tools=ToolRegistry(settings),
        guardrails=GuardrailsEngine(limits),
        lease_manager=RunLeaseManager(redis, settings),  # type: ignore[arg-type]
        checkpointer=MemorySaver(),
    )


def _latest_approval_id(redis: FakeRedis, settings: Settings) -> str:
    events = redis.dump_stream(settings.redis_stream_events)
    approval = next(event for event in reversed(events) if event["type"] == "approval.requested")
    return str(approval["data"]["approvalId"])


def _hitl_spec() -> ResolvedSpec:
    graph = GraphSpec(
        schemaVersion="1.0",
        meta=GraphMeta(name="HITL"),
        nodes=[
            GraphNode(
                id="n_trigger",
                type="trigger",
                position=NodePosition(x=0, y=0),
                properties={
                    "triggerType": "manual",
                    "inputSchema": {"type": "object", "properties": {"task": {"type": "string"}}},
                },
            ),
            GraphNode(
                id="n_approval",
                type="human_approval",
                position=NodePosition(x=200, y=0),
                properties={
                    "title": "Review",
                    "instructions": "Approve",
                    "presentMapping": {"task": "{{input.task}}"},
                    "editableSchema": {
                        "type": "object",
                        "properties": {"comment": {"type": "string"}},
                        "additionalProperties": False,
                    },
                },
            ),
            GraphNode(
                id="n_done",
                type="agent",
                position=NodePosition(x=400, y=0),
                properties={
                    "agentRef": {"agentId": "019bbf7a-5c01-7d63-9ab7-a7fa83d4a901", "version": "current"},
                    "outputKey": "final",
                },
            ),
        ],
        edges=[
            GraphEdge(id="e1", source="n_trigger", target="n_approval"),
            GraphEdge(id="e2", source="n_approval", target="n_done", sourceHandle="approved"),
            GraphEdge(id="e3", source="n_approval", target="n_done", sourceHandle="rejected"),
        ],
    )
    return _resolved_spec().__class__(
        graphSpec=graph,
        agentPins=_resolved_spec().agentPins,
        teamSnapshots={},
        toolSnapshots={},
    )


@pytest.mark.asyncio
async def test_golden_graph_runs_with_fake_provider(settings: Settings) -> None:
    redis = FakeRedis()
    ctx = _context(settings, redis)
    engine = LangGraphEngine(ctx, MemorySaver())
    plan = engine.compile(_resolved_spec())
    final = await engine.start(
        plan,
        {"task": "demo", "repeat": False},
        "01900000-0000-7000-8000-000000000020",
        "01900000-0000-7000-8000-000000000011",
        "019bbf7a5c017d639ab7a7fa83d4a912",
    )
    assert final.nodes.get("n_agent") is not None or final.nodes.get("final") is not None
    events = redis.dump_stream(settings.redis_stream_events)
    assert any(event["type"] == "step.started" for event in events)


@pytest.mark.asyncio
async def test_hitl_interrupts_run(settings: Settings) -> None:
    redis = FakeRedis()
    ctx = _context(settings, redis)
    engine = LangGraphEngine(ctx, MemorySaver())
    plan = engine.compile(_hitl_spec())
    paused = await engine.start(
        plan,
        {"task": "demo"},
        "01900000-0000-7000-8000-000000000030",
        "01900000-0000-7000-8000-000000000011",
        "019bbf7a5c017d639ab7a7fa83d4a912",
    )
    assert paused.runtime.get("awaitingApproval") is True
    events = redis.dump_stream(settings.redis_stream_events)
    assert any(event["type"] == "approval.requested" for event in events)
    approval_event = next(event for event in events if event["type"] == "approval.requested")
    approval_step_id = approval_event["data"]["stepId"]
    assert any(
        event["type"] == "step.started"
        and event["data"]["stepId"] == approval_step_id
        and event["data"]["nodeId"] == "n_approval"
        for event in events
    )


@pytest.mark.asyncio
async def test_hitl_edit_merges_payload(settings: Settings) -> None:
    redis = FakeRedis()
    ctx = _context(settings, redis)
    engine = LangGraphEngine(ctx, MemorySaver())
    plan = engine.compile(_hitl_spec())
    run_id = "01900000-0000-7000-8000-000000000021"
    await engine.start(
        plan,
        {"task": "demo"},
        run_id,
        "01900000-0000-7000-8000-000000000011",
        "019bbf7a5c017d639ab7a7fa83d4a912",
    )
    final = await engine.resume(
        run_id,
        ApprovalDecision(
            approvalId=_latest_approval_id(redis, settings),
            action="edit",
            editedPayload={"comment": "updated"},
            idempotencyKey="idem-1",
        ),
    )
    assert final.nodes["n_approval"]["decision"] == "edit"
    assert (
        len(
            [
                event
                for event in redis.dump_stream(
                    settings.redis_stream_events,
                )
                if event["type"] == "approval.requested"
            ]
        )
        == 1
    )


@pytest.mark.asyncio
async def test_hitl_edit_rejects_payload_outside_editable_schema(
    settings: Settings,
) -> None:
    from aios_runtime.errors import TerminalError

    redis = FakeRedis()
    ctx = _context(settings, redis)
    engine = LangGraphEngine(ctx, MemorySaver())
    plan = engine.compile(_hitl_spec())
    run_id = "01900000-0000-7000-8000-000000000022"
    await engine.start(
        plan,
        {"task": "demo"},
        run_id,
        "01900000-0000-7000-8000-000000000011",
        "019bbf7a5c017d639ab7a7fa83d4a912",
    )

    with pytest.raises(TerminalError, match="Edited approval payload is invalid"):
        await engine.resume(
            run_id,
            ApprovalDecision(
                approvalId=_latest_approval_id(redis, settings),
                action="edit",
                editedPayload={"comment": 42},
                idempotencyKey="idem-invalid-edit",
            ),
        )


@pytest.mark.asyncio
async def test_hitl_reject_routes_rejected(settings: Settings) -> None:
    redis = FakeRedis()
    ctx = _context(settings, redis)
    engine = LangGraphEngine(ctx, MemorySaver())
    plan = engine.compile(_hitl_spec())
    run_id = "01900000-0000-7000-8000-000000000031"
    await engine.start(
        plan,
        {"task": "demo"},
        run_id,
        "01900000-0000-7000-8000-000000000011",
        "019bbf7a5c017d639ab7a7fa83d4a912",
    )
    final = await engine.resume(
        run_id,
        ApprovalDecision(
            approvalId=_latest_approval_id(redis, settings),
            action="reject",
            comment="no",
            idempotencyKey="idem-2",
        ),
    )
    assert final.nodes["n_approval"]["decision"] == "reject"
    assert final.runtime.get("lastRoutes", {}).get("n_approval") == "rejected"


@pytest.mark.asyncio
async def test_resume_after_plan_eviction(settings: Settings) -> None:
    redis = FakeRedis()
    ctx = _context(settings, redis)
    checkpointer = MemorySaver()
    engine = LangGraphEngine(ctx, checkpointer)
    plan = engine.compile(_hitl_spec())
    run_id = "01900000-0000-7000-8000-000000000040"
    await engine.start(
        plan,
        {"task": "demo"},
        run_id,
        "01900000-0000-7000-8000-000000000011",
        "019bbf7a5c017d639ab7a7fa83d4a912",
    )
    engine._plans.pop(run_id, None)
    final = await engine.resume(
        run_id,
        ApprovalDecision(
            approvalId=_latest_approval_id(redis, settings),
            action="approve",
            idempotencyKey="idem-3",
        ),
    )
    assert final.nodes["n_approval"]["decision"] == "approve"


@pytest.mark.asyncio
async def test_count_loop_reexecutes_body_until_exit(
    settings: Settings,
) -> None:
    redis = FakeRedis()
    ctx = _context(settings, redis)
    agent_id = "019bbf7a-5c01-7d63-9ab7-a7fa83d4a901"
    graph = GraphSpec(
        schemaVersion="1.0",
        meta=GraphMeta(name="Loop"),
        nodes=[
            GraphNode(
                id="trigger",
                type="trigger",
                position=NodePosition(x=0, y=0),
                properties={
                    "triggerType": "manual",
                    "inputSchema": {"type": "object"},
                },
            ),
            GraphNode(
                id="loop",
                type="loop",
                position=NodePosition(x=100, y=0),
                properties={
                    "mode": "count",
                    "count": 2,
                    "maxIterations": 2,
                },
            ),
            GraphNode(
                id="body",
                type="agent",
                position=NodePosition(x=200, y=0),
                properties={
                    "agentRef": {
                        "agentId": agent_id,
                        "version": "current",
                    },
                    "outputKey": "bodyOutput",
                },
            ),
            GraphNode(
                id="done",
                type="agent",
                position=NodePosition(x=300, y=0),
                properties={
                    "agentRef": {
                        "agentId": agent_id,
                        "version": "current",
                    },
                    "outputKey": "final",
                },
            ),
        ],
        edges=[
            GraphEdge(id="e1", source="trigger", target="loop"),
            GraphEdge(
                id="e2",
                source="loop",
                target="body",
                sourceHandle="iterate",
            ),
            GraphEdge(id="e3", source="body", target="loop"),
            GraphEdge(
                id="e4",
                source="loop",
                target="done",
                sourceHandle="exit",
            ),
        ],
    )
    resolved = _resolved_spec().model_copy(update={"graphSpec": graph, "teamSnapshots": {}, "toolSnapshots": {}})
    engine = LangGraphEngine(ctx, MemorySaver())
    final = await engine.start(
        engine.compile(resolved),
        {},
        "01900000-0000-7000-8000-000000000050",
        "01900000-0000-7000-8000-000000000011",
        "019bbf7a5c017d639ab7a7fa83d4a912",
    )

    assert final.meta.loopCounters["loop"] == 2
    assert final.runtime["nodeExecutions"]["loop"] == 3
    assert final.runtime["nodeExecutions"]["body"] == 2


@pytest.mark.asyncio
async def test_decision_loop_parallel_units(settings: Settings) -> None:
    from aios_runtime.executors.decision import execute as decision_execute
    from aios_runtime.executors.loop import execute as loop_execute
    from aios_runtime.models.contracts import GraphNode, RunMeta, RunState

    state = RunState(
        input={"repeat": True},
        nodes={},
        meta=RunMeta(
            runId="r1",
            workflowVersionId="w1",
            startedAt="2026-07-22T00:00:00.000Z",
            traceId="trace",
        ),
    )
    decision_node = GraphNode(
        id="n_decision",
        type="decision",
        position=NodePosition(x=0, y=0),
        properties={
            "conditions": [
                {
                    "id": "repeat",
                    "label": "Repeat",
                    "when": {"field": "input.repeat", "op": "eq", "value": True},
                }
            ],
            "defaultHandle": "done",
        },
    )
    state = await decision_execute(ctx := _context(settings, FakeRedis()), decision_node, state)
    assert state.runtime["lastRoute"] == "repeat"

    loop_node = GraphNode(
        id="n_loop",
        type="loop",
        position=NodePosition(x=0, y=0),
        properties={"mode": "count", "count": 2, "maxIterations": 2},
    )
    state = await loop_execute(ctx, loop_node, state)
    assert state.runtime["lastRoute"] == "iterate"


@pytest.mark.asyncio
async def test_team_retries_a_transient_member_failure(
    settings: Settings,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    from aios_runtime.executors.team import execute as team_execute
    from aios_runtime.models.contracts import RunMeta, RunState

    ctx = _context(settings, FakeRedis())
    original_invoke = ctx.router._fake.invoke
    attempts = 0

    async def flaky_invoke(**kwargs):
        nonlocal attempts
        attempts += 1
        if attempts == 1:
            raise ProviderError("simulated member failure", retryable=True)
        return await original_invoke(**kwargs)

    monkeypatch.setattr(ctx.router._fake, "invoke", flaky_invoke)
    node = GraphNode(
        id="delivery",
        type="team",
        position=NodePosition(x=0, y=0),
        properties={
            "teamRef": {
                "teamId": "019bbf7a-5c01-7d63-9ab7-a7fa83d4a902",
            },
            "mode": "dynamic",
            "supervisorConfig": {"maxTurns": 1, "retryMax": 1},
        },
    )
    state = RunState(
        input={"task": "retry"},
        nodes={},
        meta=RunMeta(
            runId="r-team-retry",
            workflowVersionId="w1",
            startedAt="2026-07-22T00:00:00.000Z",
            traceId="trace",
        ),
    )

    final = await team_execute(ctx, node, state)

    assert attempts == 2
    assert len(final.nodes["delivery"]["members"]) == 1
