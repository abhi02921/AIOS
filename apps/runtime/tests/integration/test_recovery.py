import json

import pytest

from aios_runtime.config import Settings
from aios_runtime.dispatcher import JobDispatcher
from aios_runtime.engine.langgraph_engine import LangGraphEngine
from aios_runtime.errors import TerminalError
from aios_runtime.events.emitter import EventEmitter
from aios_runtime.executors.context import ExecutionContext
from aios_runtime.harness.guardrails import GuardrailLimits, GuardrailsEngine
from aios_runtime.lease import RunLeaseManager
from aios_runtime.models.contracts import GraphMeta, GraphSpec, ResolvedSpec, RunJobEnvelope
from aios_runtime.recovery.sweep import recovery_sweep
from aios_runtime.router.model_router import ModelRouter
from aios_runtime.tools.registry import ToolRegistry
from tests.fakes.redis import FakeRedis


def _ctx(settings: Settings, redis: FakeRedis) -> ExecutionContext:
    return ExecutionContext(
        resolved_spec=ResolvedSpec(
            graphSpec=GraphSpec(
                schemaVersion="1.0",
                meta=GraphMeta(name="x"),
                nodes=[],
                edges=[],
            )
        ),
        emitter=EventEmitter(redis, settings, "worker-1"),  # type: ignore[arg-type]
        router=ModelRouter(settings),
        tools=ToolRegistry(settings),
        guardrails=GuardrailsEngine(GuardrailLimits(max_steps=10, max_tokens=1000, max_cost_usd=1.0, max_seconds=60)),
        lease_manager=RunLeaseManager(redis, settings),  # type: ignore[arg-type]
    )


@pytest.mark.asyncio
async def test_terminal_failure_moves_job_to_dlq(settings: Settings) -> None:
    redis = FakeRedis()
    ctx = _ctx(settings, redis)
    engine = LangGraphEngine(ctx, None)  # type: ignore[arg-type]
    dispatcher = JobDispatcher(ctx, engine, "worker-1", settings)
    job = RunJobEnvelope(
        schemaVersion="1.0",
        jobId="019bbf7a-5c01-7d63-9ab7-a7fa83d4a991",
        type="start",
        runId="01900000-0000-7000-8000-000000000010",
        workflowVersionId="01900000-0000-7000-8000-000000000011",
        resolvedSpec=None,
        inputs={"task": "x"},
        traceId="019bbf7a5c017d639ab7a7fa83d4a912",
        enqueuedAt="2026-07-22T00:00:00.000Z",
    )
    with pytest.raises(TerminalError):
        await dispatcher.dispatch("1-0", job.model_dump_json())
    await dispatcher.move_to_dlq(redis, settings, "1-0", job.model_dump_json(), "invalid")
    dlq = redis.streams.get(settings.redis_stream_jobs_dlq, [])
    assert len(dlq) == 1
    assert dlq[0][1]["error"] == "invalid"


@pytest.mark.asyncio
async def test_autoclaim_reclaims_pending_jobs(settings: Settings) -> None:
    redis = FakeRedis()
    payload = json.dumps(
        {
            "schemaVersion": "1.0",
            "jobId": "j1",
            "type": "cancel",
            "runId": "r1",
            "traceId": "t" * 16,
            "enqueuedAt": "2026-07-22T00:00:00.000Z",
        }
    )
    redis.streams[settings.redis_stream_jobs] = [("1-0", {"payload": payload})]
    redis.pending[f"{settings.redis_stream_jobs}:{settings.redis_jobs_group}"]["1-0"] = {"payload": payload}
    reclaimed: list[str] = []

    async def capture(entry_id: str, _payload: dict) -> None:
        reclaimed.append(entry_id)

    await recovery_sweep(redis, settings, capture)  # type: ignore[arg-type]
    assert reclaimed == ["1-0"]
