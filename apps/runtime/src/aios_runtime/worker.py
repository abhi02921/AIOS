"""Custom asyncio Redis Streams worker."""

from __future__ import annotations

import asyncio
import json
from collections.abc import Awaitable, Callable
from typing import Any, cast

from redis.asyncio import Redis
from redis.exceptions import ResponseError
from redis.exceptions import TimeoutError as RedisTimeoutError

from aios_runtime.checkpoint.postgres_saver import (
    close_checkpointers,
    create_checkpointer,
)
from aios_runtime.config import Settings, get_settings
from aios_runtime.control.cancel_listener import run_cancel_listener
from aios_runtime.dispatcher import JobDispatcher
from aios_runtime.engine.langgraph_engine import LangGraphEngine
from aios_runtime.errors import RetryableError, TerminalError
from aios_runtime.events.emitter import EventEmitter
from aios_runtime.executors.context import ExecutionContext
from aios_runtime.harness.guardrails import GuardrailLimits, GuardrailsEngine
from aios_runtime.lease import RunLeaseManager
from aios_runtime.logging import configure_logging, get_logger
from aios_runtime.models.contracts import GraphMeta, GraphSpec, ResolvedSpec
from aios_runtime.recovery.sweep import recovery_sweep
from aios_runtime.router.model_router import ModelRouter
from aios_runtime.telemetry.tracer import init_tracer, shutdown_tracer
from aios_runtime.tools.registry import ToolRegistry
from aios_runtime.tools.result_store import ToolResultStore

logger = get_logger(__name__)
_SUPERVISOR_RESTART_DELAY_SECONDS = 1.0


async def ensure_consumer_group(redis: Redis, stream: str, group: str) -> None:
    try:
        await redis.xgroup_create(stream, group, id="0", mkstream=True)
    except ResponseError as exc:
        if "BUSYGROUP" not in str(exc):
            raise


class RuntimeWorker:
    def __init__(self, settings: Settings) -> None:
        self._settings = settings
        self._redis: Redis | None = None
        self._tasks: dict[str, asyncio.Task[None]] = {}
        self._task_failures: dict[str, str] = {}
        self._stopping = False
        self.engine: LangGraphEngine | None = None

    async def start(self) -> LangGraphEngine:
        configure_logging(self._settings.log_level)
        init_tracer(self._settings)
        self._redis = Redis.from_url(self._settings.redis_url, decode_responses=True)
        redis = self._redis
        await ensure_consumer_group(redis, self._settings.redis_stream_jobs, self._settings.redis_jobs_group)

        checkpointer = await create_checkpointer(self._settings)
        guardrails = GuardrailsEngine(
            GuardrailLimits(
                max_steps=self._settings.guardrail_max_steps,
                max_tokens=self._settings.guardrail_max_tokens,
                max_cost_usd=self._settings.guardrail_max_cost_usd,
                max_seconds=self._settings.guardrail_max_seconds,
            )
        )
        placeholder_spec = ResolvedSpec(
            graphSpec=GraphSpec(
                schemaVersion="1.0",
                meta=GraphMeta(name="placeholder"),
                nodes=[],
                edges=[],
            )
        )
        ctx = ExecutionContext(
            resolved_spec=placeholder_spec,
            emitter=EventEmitter(redis, self._settings, self._settings.worker_consumer_name),
            router=ModelRouter(self._settings),
            tools=ToolRegistry(self._settings),
            guardrails=guardrails,
            lease_manager=RunLeaseManager(redis, self._settings),
            tool_results=ToolResultStore(redis, self._settings),
            checkpointer=checkpointer,
        )
        engine = LangGraphEngine(ctx, checkpointer)
        self.engine = engine
        dispatcher = JobDispatcher(
            ctx,
            engine,
            self._settings.worker_consumer_name,
            self._settings,
            redis,
        )

        self._start_supervised(
            "cancel-listener",
            lambda: run_cancel_listener(redis, self._settings, ctx),
        )
        self._start_supervised(
            "recovery-sweep",
            lambda: self._autoclaim_loop(dispatcher),
        )
        self._start_supervised(
            "stream-consumer",
            lambda: self._consume_loop(dispatcher),
        )
        return engine

    def is_healthy(self) -> bool:
        return (
            len(self._tasks) == 3
            and all(not task.done() for task in self._tasks.values())
            and not self._task_failures
        )

    def health_details(self) -> dict[str, Any]:
        return {
            "healthy": self.is_healthy(),
            "loops": {
                name: {
                    "running": not task.done(),
                    **(
                        {"error": self._task_failures[name]}
                        if name in self._task_failures
                        else {}
                    ),
                }
                for name, task in self._tasks.items()
            },
        }

    def _start_supervised(
        self,
        name: str,
        factory: Callable[[], Awaitable[None]],
    ) -> None:
        self._tasks[name] = asyncio.create_task(
            self._supervise(name, factory),
            name=f"aios-{name}",
        )

    async def _supervise(
        self,
        name: str,
        factory: Callable[[], Awaitable[None]],
    ) -> None:
        while not self._stopping:
            self._task_failures.pop(name, None)
            try:
                await factory()
                if not self._stopping:
                    raise RuntimeError(f"Worker loop {name} exited unexpectedly.")
            except asyncio.CancelledError:
                raise
            except Exception as exc:  # noqa: BLE001
                self._task_failures[name] = str(exc)
                logger.exception(
                    "worker_loop_failed",
                    loop=name,
                    error=str(exc),
                )
                await asyncio.sleep(_SUPERVISOR_RESTART_DELAY_SECONDS)

    async def _consume_loop(self, dispatcher: JobDispatcher) -> None:
        assert self._redis is not None
        while True:
            try:
                entries = await self._redis.xreadgroup(
                    self._settings.redis_jobs_group,
                    self._settings.worker_consumer_name,
                    {self._settings.redis_stream_jobs: ">"},
                    count=self._settings.job_batch_size,
                    block=self._settings.job_block_ms,
                )
            except RedisTimeoutError:
                continue
            if not entries:
                continue
            typed_entries = cast(
                list[tuple[str, list[tuple[str, dict[str, str]]]]],
                entries,
            )
            for _stream_name, message_batch in typed_entries:
                if not isinstance(message_batch, list):
                    continue
                for entry_id, fields in message_batch:
                    if not isinstance(fields, dict):
                        continue
                    await self._handle_message(dispatcher, entry_id, fields)

    async def _autoclaim_loop(self, dispatcher: JobDispatcher) -> None:
        assert self._redis is not None
        while True:
            await recovery_sweep(
                self._redis,
                self._settings,
                lambda entry_id, payload: self._handle_message(dispatcher, entry_id, payload),
            )
            await asyncio.sleep(self._settings.autoclaim_interval_ms / 1000)

    async def _handle_message(
        self,
        dispatcher: JobDispatcher,
        entry_id: str,
        fields: dict[str, Any],
    ) -> None:
        assert self._redis is not None
        payload_raw = fields.get("payload", "{}")
        if not isinstance(payload_raw, (str, dict)):
            payload_raw = "{}"
        payload_for_dlq = (
            payload_raw if isinstance(payload_raw, str) else json.dumps(payload_raw, separators=(",", ":"))
        )
        attempt = await self._delivery_count(entry_id)
        try:
            await dispatcher.dispatch(entry_id, payload_raw, attempt=attempt)
            await self._redis.xack(self._settings.redis_stream_jobs, self._settings.redis_jobs_group, entry_id)
        except RetryableError as exc:
            if attempt >= self._settings.max_job_retries:
                logger.error(
                    "job_retry_budget_exhausted",
                    entry_id=entry_id,
                    attempt=attempt,
                    error=str(exc),
                )
                await dispatcher.move_to_dlq(
                    self._redis,
                    self._settings,
                    entry_id,
                    payload_for_dlq,
                    str(exc),
                )
                await self._redis.xack(
                    self._settings.redis_stream_jobs,
                    self._settings.redis_jobs_group,
                    entry_id,
                )
                return
            logger.warning("retryable_job_failure", entry_id=entry_id, error=str(exc))
        except TerminalError as exc:
            logger.error("terminal_job_failure", entry_id=entry_id, error=str(exc))
            await dispatcher.move_to_dlq(
                self._redis,
                self._settings,
                entry_id,
                payload_for_dlq,
                str(exc),
            )
            await self._redis.xack(self._settings.redis_stream_jobs, self._settings.redis_jobs_group, entry_id)
        except Exception as exc:  # noqa: BLE001
            logger.exception(
                "unexpected_job_failure",
                entry_id=entry_id,
                attempt=attempt,
                error=str(exc),
            )
            if attempt >= self._settings.max_job_retries:
                await dispatcher.move_to_dlq(
                    self._redis,
                    self._settings,
                    entry_id,
                    payload_for_dlq,
                    f"Unexpected job failure: {exc}",
                )
                await self._redis.xack(
                    self._settings.redis_stream_jobs,
                    self._settings.redis_jobs_group,
                    entry_id,
                )

    async def stop(self) -> None:
        self._stopping = True
        for task in self._tasks.values():
            task.cancel()
        if self._tasks:
            await asyncio.gather(*self._tasks.values(), return_exceptions=True)
        self._tasks.clear()
        self._task_failures.clear()
        if self._redis is not None:
            await self._redis.aclose()
        await close_checkpointers()
        shutdown_tracer()

    async def _delivery_count(self, entry_id: str) -> int:
        assert self._redis is not None
        rows = await self._redis.xpending_range(
            self._settings.redis_stream_jobs,
            self._settings.redis_jobs_group,
            min=entry_id,
            max=entry_id,
            count=1,
        )
        if not rows:
            return 1
        row = rows[0]
        if isinstance(row, dict):
            return max(1, int(row.get("times_delivered", 1)))
        return 1


async def run_worker(settings: Settings | None = None) -> RuntimeWorker:
    worker = RuntimeWorker(settings or get_settings())
    await worker.start()
    await asyncio.Event().wait()
    return worker
