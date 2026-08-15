import asyncio
import contextlib
import json
from collections.abc import AsyncIterator

import pytest

from aios_runtime.config import Settings
from aios_runtime.control.cancel_listener import run_cancel_listener
from aios_runtime.executors.context import ExecutionContext
from aios_runtime.harness.guardrails import GuardrailLimits, GuardrailsEngine
from aios_runtime.models.contracts import GraphMeta, GraphSpec, ResolvedSpec
from tests.fakes.redis import FakeRedis


class FakePubSub:
    def __init__(self, messages: list[dict]) -> None:
        self._messages = messages

    async def subscribe(self, _channel: str) -> None:
        return None

    async def unsubscribe(self, _channel: str) -> None:
        return None

    async def listen(self) -> AsyncIterator[dict]:
        for message in self._messages:
            yield message


class CancelFakeRedis(FakeRedis):
    def __init__(self) -> None:
        super().__init__()
        self._pubsub_messages = [
            {"type": "subscribe", "data": 1},
            {
                "type": "message",
                "data": json.dumps({"signal": "cancel", "runId": "run-cancel-1"}),
            },
        ]

    def pubsub(self) -> FakePubSub:
        return FakePubSub(self._pubsub_messages)


def _ctx(settings: Settings) -> ExecutionContext:
    return ExecutionContext(
        resolved_spec=ResolvedSpec(
            graphSpec=GraphSpec(schemaVersion="1.0", meta=GraphMeta(name="x"), nodes=[], edges=[])
        ),
        emitter=None,  # type: ignore[arg-type]
        router=None,  # type: ignore[arg-type]
        tools=None,  # type: ignore[arg-type]
        guardrails=GuardrailsEngine(GuardrailLimits(max_steps=10, max_tokens=1000, max_cost_usd=1.0, max_seconds=60)),
        lease_manager=None,  # type: ignore[arg-type]
    )


@pytest.mark.asyncio
async def test_cancel_listener_marks_run_canceled(settings: Settings) -> None:
    redis = CancelFakeRedis()
    ctx = _ctx(settings)
    task = asyncio.create_task(run_cancel_listener(redis, settings, ctx))  # type: ignore[arg-type]
    await asyncio.sleep(0.05)
    assert ctx.is_canceled("run-cancel-1")
    task.cancel()
    with contextlib.suppress(asyncio.CancelledError):
        await task
