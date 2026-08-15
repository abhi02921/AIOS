"""Job routing for start/resume/cancel."""

from __future__ import annotations

import asyncio
import json
from contextlib import suppress
from typing import Any

from pydantic import ValidationError

from aios_runtime.config import Settings
from aios_runtime.engine.langgraph_engine import LangGraphEngine
from aios_runtime.errors import (
    CanceledError,
    LeaseNotAcquiredError,
    RetryableError,
    TerminalError,
)
from aios_runtime.executors.context import ExecutionContext
from aios_runtime.generated.graph_spec import GraphSpec as GeneratedGraphSpec
from aios_runtime.generated.redis_envelope import (
    RunJobEnvelope as GeneratedRunJobEnvelope,
)
from aios_runtime.harness.guardrails import GuardrailLimits, GuardrailsEngine
from aios_runtime.logging import get_logger
from aios_runtime.models.contracts import RunJobEnvelope

logger = get_logger(__name__)


class JobDispatcher:
    def __init__(
        self,
        ctx: ExecutionContext,
        engine: LangGraphEngine,
        worker_id: str,
        settings: Settings,
        redis: Any | None = None,
    ) -> None:
        self._ctx = ctx
        self._engine = engine
        self._worker_id = worker_id
        self._settings = settings
        self._redis = redis

    async def dispatch(
        self,
        entry_id: str,
        raw_payload: dict[str, Any] | str,
        *,
        attempt: int = 1,
    ) -> None:
        try:
            payload = raw_payload if isinstance(raw_payload, dict) else json.loads(raw_payload)
            GeneratedRunJobEnvelope.model_validate(payload)
            job = RunJobEnvelope.model_validate(payload)
        except (json.JSONDecodeError, ValidationError, TypeError) as exc:
            raise TerminalError(f"Invalid job envelope: {exc}") from exc

        if await self._is_processed(job.jobId):
            logger.info("duplicate_job_skipped", job_id=job.jobId)
            return

        lease = await self._ctx.lease_manager.acquire(job.runId, self._worker_id)
        if lease is None:
            raise LeaseNotAcquiredError(f"Lease held for run {job.runId}")

        async def renew_lease() -> None:
            if lease and not await self._ctx.lease_manager.renew(lease):
                raise RetryableError("Lease renewal failed.")

        self._ctx.on_step_complete = renew_lease
        self._ctx.lease_handle = lease
        lease_lost = False
        dispatch_task = asyncio.current_task()

        async def heartbeat() -> None:
            nonlocal lease_lost
            while True:
                await asyncio.sleep(
                    self._settings.heartbeat_interval_ms / 1000,
                )
                if not await self._ctx.lease_manager.renew(lease):
                    lease_lost = True
                    if dispatch_task is not None:
                        dispatch_task.cancel()
                    return

        heartbeat_task = asyncio.create_task(heartbeat())

        try:
            if job.type == "cancel":
                self._ctx.mark_canceled(job.runId)
                await self._engine.cancel(job.runId)
                await self._mark_processed(job.jobId)
                return

            if job.type == "start":
                if job.resolvedSpec is None or job.inputs is None or job.workflowVersionId is None:
                    raise TerminalError("Start job missing resolvedSpec/inputs/workflowVersionId.")
                resolved = job.resolvedSpec
                GeneratedGraphSpec.model_validate(
                    resolved.graphSpec.model_dump(),
                )
                self._ctx.resolved_spec = resolved
                self._ctx.guardrails = GuardrailsEngine.from_guardrails(
                    resolved.graphSpec.meta.guardrails,
                    GuardrailLimits(
                        max_steps=self._ctx.guardrails._limits.max_steps,
                        max_tokens=self._ctx.guardrails._limits.max_tokens,
                        max_cost_usd=self._ctx.guardrails._limits.max_cost_usd,
                        max_seconds=self._ctx.guardrails._limits.max_seconds,
                    ),
                )
                plan = self._engine.compile(resolved)
                await self._engine.start(
                    plan,
                    job.inputs,
                    job.runId,
                    job.workflowVersionId,
                    job.traceId,
                )
            elif job.type == "resume":
                if job.decision is None:
                    raise TerminalError("Resume job missing decision.")
                await self._engine.resume(job.runId, job.decision)
            await self._mark_processed(job.jobId)
        except asyncio.CancelledError:
            if lease_lost:
                raise RetryableError("Lease heartbeat was lost.") from None
            raise
        except CanceledError:
            self._ctx.processed_job_ids.add(job.jobId)
        except TerminalError:
            raise
        except LeaseNotAcquiredError:
            raise
        except RetryableError:
            raise
        except Exception as exc:  # noqa: BLE001
            if attempt >= self._settings.max_job_retries:
                raise TerminalError(str(exc)) from exc
            raise RetryableError(str(exc)) from exc
        finally:
            heartbeat_task.cancel()
            with suppress(asyncio.CancelledError):
                await heartbeat_task
            if lease:
                await self._ctx.lease_manager.release(lease)
                self._ctx.lease_handle = None
            self._ctx.on_step_complete = None

    async def move_to_dlq(self, redis, settings, entry_id: str, payload: str, error: str) -> None:
        await redis.xadd(
            settings.redis_stream_jobs_dlq,
            {
                "originalId": entry_id,
                "payload": payload,
                "error": error,
            },
        )

    async def _is_processed(self, job_id: str) -> bool:
        if job_id in self._ctx.processed_job_ids:
            return True
        if self._redis is None:
            return False
        return bool(await self._redis.get(f"aios:run:job-complete:{job_id}"))

    async def _mark_processed(self, job_id: str) -> None:
        self._ctx.processed_job_ids.add(job_id)
        if self._redis is not None:
            await self._redis.set(
                f"aios:run:job-complete:{job_id}",
                "1",
                nx=True,
                ex=self._settings.event_dedup_ttl_seconds,
            )
