from unittest.mock import AsyncMock

import pytest

from aios_runtime.config import Settings
from aios_runtime.errors import TerminalError, ToolError
from aios_runtime.executors.context import ExecutionContext
from aios_runtime.executors.tool import execute as tool_execute
from aios_runtime.harness.guardrails import GuardrailLimits, GuardrailsEngine
from aios_runtime.lease import RunLeaseManager
from aios_runtime.models.contracts import (
    GraphMeta,
    GraphNode,
    GraphSpec,
    NodePosition,
    ResolvedSpec,
    RunMeta,
    RunState,
    ToolSnapshot,
)
from aios_runtime.router.model_router import ModelRouter
from aios_runtime.tools.registry import ToolRegistry
from aios_runtime.tools.result_store import ToolResultStore
from tests.fakes.redis import FakeRedis


def _ctx(settings: Settings) -> ExecutionContext:
    redis = FakeRedis()
    return ExecutionContext(
        resolved_spec=ResolvedSpec(
            graphSpec=GraphSpec(
                schemaVersion="1.0",
                meta=GraphMeta(name="x"),
                nodes=[],
                edges=[],
            ),
            toolSnapshots={
                "json_transform": ToolSnapshot(
                    toolId="json_transform",
                    key="json_transform",
                    kind="builtin",
                    config={"source": {"value": 1}, "template": {"value": "$.value"}},
                ),
                "http_request": ToolSnapshot(
                    toolId="http_request",
                    key="http_request",
                    kind="http",
                    config={
                        "method": "POST",
                        "url": "https://example.test/side-effect",
                    },
                ),
            },
        ),
        emitter=None,  # type: ignore[arg-type]
        router=ModelRouter(settings),
        tools=ToolRegistry(settings),
        guardrails=GuardrailsEngine(
            GuardrailLimits(
                max_steps=10,
                max_tokens=1000,
                max_cost_usd=1.0,
                max_seconds=60,
            )
        ),
        lease_manager=RunLeaseManager(redis, settings),  # type: ignore[arg-type]
        tool_results=ToolResultStore(redis, settings),  # type: ignore[arg-type]
    )


@pytest.mark.asyncio
async def test_tool_fingerprint_prevents_duplicate_side_effect(settings: Settings) -> None:
    ctx = _ctx(settings)
    node = GraphNode(
        id="n_tool",
        type="tool",
        position=NodePosition(x=0, y=0),
        properties={"toolId": "json_transform", "config": {}},
    )
    state = RunState(
        input={},
        nodes={},
        meta=RunMeta(
            runId="r1",
            workflowVersionId="w1",
            startedAt="2026-07-22T00:00:00.000Z",
            traceId="trace",
        ),
    )
    first = await tool_execute(ctx, node, state)
    second = await tool_execute(ctx, node, first)
    assert first.nodes["n_tool"] == second.nodes["n_tool"]


@pytest.mark.asyncio
async def test_tool_result_survives_checkpoint_state_loss(settings: Settings) -> None:
    ctx = _ctx(settings)
    node = GraphNode(
        id="n_tool",
        type="tool",
        position=NodePosition(x=0, y=0),
        properties={"toolId": "json_transform", "config": {}},
    )
    state = RunState(
        input={},
        nodes={},
        meta=RunMeta(
            runId="r1",
            workflowVersionId="w1",
            startedAt="2026-07-22T00:00:00.000Z",
            traceId="trace",
        ),
    )
    completed = await tool_execute(ctx, node, state)
    expected = completed.nodes["n_tool"]

    replayed_state = state.model_copy(
        deep=True,
        update={"nodes": {}, "runtime": {}},
    )
    ctx.tools.invoke = AsyncMock(side_effect=AssertionError("tool must not be reinvoked"))  # type: ignore[method-assign]

    replayed = await tool_execute(ctx, node, replayed_state)

    assert replayed.nodes["n_tool"] == expected
    ctx.tools.invoke.assert_not_awaited()


@pytest.mark.asyncio
async def test_interrupted_tool_claim_refuses_side_effect_replay(
    settings: Settings,
) -> None:
    ctx = _ctx(settings)
    assert ctx.tool_results is not None

    claimed_result = await ctx.tool_results.claim("interrupted-side-effect")

    assert claimed_result is None
    with pytest.raises(TerminalError, match="refusing to repeat"):
        await ctx.tool_results.claim("interrupted-side-effect")

    await ctx.tool_results.claim("idempotent-http-request")
    assert (
        await ctx.tool_results.claim(
            "idempotent-http-request",
            allow_pending_retry=True,
        )
        is None
    )


@pytest.mark.asyncio
async def test_http_side_effect_is_exactly_once_across_interrupted_replay(
    settings: Settings,
) -> None:
    ctx = _ctx(settings)
    node = GraphNode(
        id="n_http",
        type="tool",
        position=NodePosition(x=0, y=0),
        properties={"toolId": "http_request", "config": {}},
    )
    state = RunState(
        input={},
        nodes={},
        meta=RunMeta(
            runId="r-http-replay",
            workflowVersionId="w1",
            startedAt="2026-07-22T00:00:00.000Z",
            traceId="trace",
        ),
    )
    calls = 0
    effects: set[str] = set()

    async def idempotent_endpoint(snapshot: ToolSnapshot, _inputs: dict) -> dict:
        nonlocal calls
        calls += 1
        headers = snapshot.config["headers"]
        assert isinstance(headers, dict)
        idempotency_key = headers["Idempotency-Key"]
        assert isinstance(idempotency_key, str)
        effects.add(idempotency_key)
        if calls == 1:
            raise ToolError("worker interrupted after the external effect")
        return {"accepted": True}

    ctx.tools.invoke = idempotent_endpoint  # type: ignore[method-assign]

    with pytest.raises(ToolError, match="worker interrupted"):
        await tool_execute(ctx, node, state)
    resumed = await tool_execute(ctx, node, state)

    assert resumed.nodes["n_http"] == {"accepted": True}
    assert calls == 2
    assert len(effects) == 1
