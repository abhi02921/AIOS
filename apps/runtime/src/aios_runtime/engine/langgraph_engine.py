"""LangGraph orchestration engine."""

from __future__ import annotations

import time
from typing import Any

from langgraph.errors import GraphInterrupt
from langgraph.types import Command

from aios_runtime.engine.compiler import Compiler, from_run_state, to_run_state
from aios_runtime.engine.protocol import ExecutionPlan
from aios_runtime.errors import (
    BudgetExceededError,
    CanceledError,
    RetryableError,
    TerminalError,
)
from aios_runtime.executors.context import ExecutionContext
from aios_runtime.harness.guardrails import GuardrailLimits, GuardrailsEngine
from aios_runtime.models.contracts import ApprovalDecision, ResolvedSpec, RunState
from aios_runtime.state.run_state import fresh_meta


class LangGraphEngine:
    def __init__(self, ctx: ExecutionContext, checkpointer: Any) -> None:
        self._ctx = ctx
        self._checkpointer = checkpointer
        self._plans: dict[str, ExecutionPlan] = {}

    async def _load_checkpoint_state(self, run_id: str) -> RunState | None:
        config = {"configurable": {"thread_id": run_id}}
        if hasattr(self._checkpointer, "aget_tuple"):
            checkpoint_tuple = await self._checkpointer.aget_tuple(config)
            if checkpoint_tuple is None:
                return None
            values = checkpoint_tuple.checkpoint.get("channel_values")
            if values:
                return to_run_state(values)
        return None

    async def _ensure_plan(self, run_id: str) -> ExecutionPlan:
        cached = self._plans.get(run_id)
        if cached is not None:
            return cached

        paused = await self._load_checkpoint_state(run_id)
        if paused is None:
            raise TerminalError(f"No checkpoint state for run {run_id}")

        resolved_payload = paused.runtime.get("resolvedSpec")
        if not isinstance(resolved_payload, dict):
            raise TerminalError(f"Missing resolvedSpec in checkpoint for run {run_id}")

        resolved = ResolvedSpec.model_validate(resolved_payload)
        self._ctx.resolved_spec = resolved
        plan = self.compile(resolved)
        self._plans[run_id] = plan
        return plan

    def compile(self, resolved: ResolvedSpec) -> ExecutionPlan:
        compiler = Compiler(self._ctx)
        compiled = compiler.build_graph(resolved, self._checkpointer)
        plan = ExecutionPlan(compiled=compiled, spec=resolved.graphSpec, resolved=resolved)
        return plan

    async def start(
        self,
        plan: ExecutionPlan,
        inputs: dict,
        run_id: str,
        workflow_version_id: str,
        trace_id: str,
    ) -> RunState:
        self._plans[run_id] = plan
        guardrails = GuardrailsEngine.from_guardrails(
            plan.spec.meta.guardrails,
            GuardrailLimits(
                max_steps=self._ctx.guardrails._limits.max_steps,
                max_tokens=self._ctx.guardrails._limits.max_tokens,
                max_cost_usd=self._ctx.guardrails._limits.max_cost_usd,
                max_seconds=self._ctx.guardrails._limits.max_seconds,
            ),
        )
        self._ctx.guardrails = guardrails
        state = RunState(
            input=inputs,
            nodes={},
            meta=fresh_meta(
                run_id=run_id,
                workflow_version_id=workflow_version_id,
                trace_id=trace_id,
            ),
            runtime={
                "startedMonotonic": time.monotonic(),
                "resolvedSpec": plan.resolved.model_dump(),
            },
        )
        self._ctx.resolved_spec = plan.resolved
        await self._ctx.emitter.emit(
            run_id=run_id,
            trace_id=trace_id,
            event_type="run.status_changed",
            data={"status": "running", "previousStatus": "queued"},
            dedup_key=f"{run_id}:status:queued:running",
        )
        config = {"configurable": {"thread_id": run_id}}
        try:
            result = await plan.compiled.ainvoke(from_run_state(state), config)
            if isinstance(result, dict) and result.get("__interrupt__"):
                snapshot = await plan.compiled.aget_state(config)
                paused = to_run_state(snapshot.values) if snapshot.values else state
                paused.runtime["awaitingApproval"] = True
                return paused
            final = to_run_state(result)
            await self._finish_run(final, status="completed")
            return final
        except GraphInterrupt:
            paused = await self.get_state(run_id) or state
            paused.runtime["awaitingApproval"] = True
            return paused
        except CanceledError:
            final = await self.get_state(run_id) or state
            await self._finish_run(final, status="canceled")
            raise
        except BudgetExceededError as exc:
            final = await self.get_state(run_id) or state
            await self._finish_run(
                final,
                status="halted_budget",
                error=str(exc),
            )
            raise
        except RetryableError:
            raise
        except Exception as exc:  # noqa: BLE001
            final = await self.get_state(run_id) or state
            await self._finish_run(final, status="failed", error=str(exc))
            raise TerminalError(str(exc)) from exc

    async def resume(self, run_id: str, decision: ApprovalDecision) -> RunState:
        plan = await self._ensure_plan(run_id)
        config = {"configurable": {"thread_id": run_id}}
        payload = decision.model_dump()
        checkpoint_state = await self.get_state(run_id)
        trace_id = checkpoint_state.meta.traceId if checkpoint_state else ""
        await self._ctx.emitter.emit(
            run_id=run_id,
            trace_id=trace_id,
            event_type="run.status_changed",
            data={"status": "running", "previousStatus": "awaiting_approval"},
            dedup_key=f"{run_id}:approval:{decision.approvalId}:resumed",
        )
        try:
            result = await plan.compiled.ainvoke(Command(resume=payload), config)
        except CanceledError:
            final = await self.get_state(run_id) or await self._load_checkpoint_state(run_id)
            if final is not None:
                await self._finish_run(final, status="canceled")
            raise
        except BudgetExceededError as exc:
            final = await self.get_state(run_id) or await self._load_checkpoint_state(run_id)
            if final is not None:
                await self._finish_run(
                    final,
                    status="halted_budget",
                    error=str(exc),
                )
            raise
        except RetryableError:
            raise
        except Exception as exc:  # noqa: BLE001
            final = await self.get_state(run_id) or await self._load_checkpoint_state(run_id)
            if final is not None:
                await self._finish_run(final, status="failed", error=str(exc))
            raise TerminalError(str(exc)) from exc
        if isinstance(result, dict) and result.get("__interrupt__"):
            snapshot = await plan.compiled.aget_state(config)
            paused = to_run_state(snapshot.values) if snapshot.values else await self.get_state(run_id)
            if paused is None:
                raise TerminalError(f"No checkpoint state for run {run_id}")
            paused.runtime["awaitingApproval"] = True
            return paused
        final = to_run_state(result)
        if final.runtime.get("awaitingApproval"):
            return final
        await self._finish_run(final, status="completed")
        return final

    async def cancel(self, run_id: str) -> None:
        self._ctx.mark_canceled(run_id)

    async def get_state(self, run_id: str) -> RunState | None:
        plan = self._plans.get(run_id)
        config = {"configurable": {"thread_id": run_id}}
        if plan is not None:
            snapshot = await plan.compiled.aget_state(config)
            if snapshot.values:
                return to_run_state(snapshot.values)
        return await self._load_checkpoint_state(run_id)

    async def _finish_run(self, state: RunState, *, status: str, error: str | None = None) -> None:
        started = state.runtime.get("startedMonotonic", time.monotonic())
        duration_ms = int((time.monotonic() - float(started)) * 1000)
        await self._ctx.emitter.emit(
            run_id=state.meta.runId,
            trace_id=state.meta.traceId,
            event_type="run.finished",
            data={
                "status": status,
                "totalTokens": state.meta.tokens.total,
                "totalCostUsd": state.meta.costUsd,
                "durationMs": duration_ms,
                **({"error": {"code": "RUN_FAILED", "message": error}} if error else {}),
            },
            dedup_key=f"{state.meta.runId}:finished:{status}",
        )
