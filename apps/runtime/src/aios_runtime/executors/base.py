"""Node execution wrapper with events, guardrails, and idempotency."""

from __future__ import annotations

import json
import time
from typing import Any

from langgraph.errors import GraphInterrupt

from aios_runtime.errors import (
    BudgetExceededError,
    CanceledError,
    ProviderError,
    RetryableError,
    TerminalError,
)
from aios_runtime.executors.context import ExecutionContext
from aios_runtime.models.contracts import GraphNode, RunState
from aios_runtime.state.run_state import new_step_id, output_key_for
from aios_runtime.telemetry.tracer import span


class NodeRunner:
    def __init__(self, ctx: ExecutionContext) -> None:
        self._ctx = ctx

    async def run_node(
        self,
        node: GraphNode,
        state: RunState,
        *,
        resume_decision: dict[str, Any] | None = None,
    ) -> RunState:
        if self._ctx.is_canceled(state.meta.runId):
            raise CanceledError(f"Run {state.meta.runId} canceled.")

        output_key = output_key_for(node.id, node.properties)
        executions = state.runtime.setdefault("nodeExecutions", {})
        occurrence = int(executions.get(node.id, 0))
        self._ctx.guardrails.before_step(state)
        step_id = new_step_id()
        started = time.perf_counter()
        started_event = await self._ctx.emitter.emit(
            run_id=state.meta.runId,
            trace_id=state.meta.traceId,
            event_type="step.started",
            data={
                "stepId": step_id,
                "nodeId": node.id,
                "nodeType": node.type,
                "name": node.label or node.id,
                "attempt": occurrence + 1,
            },
            dedup_key=(f"{state.meta.runId}:node:{node.id}:execution:{occurrence}:started"),
        )
        step_id = str(started_event.data["stepId"])
        state.runtime.setdefault("activeStepIds", {})[node.id] = step_id

        status = "succeeded"
        error: dict[str, Any] | None = None
        tokens_before = state.meta.tokens.total
        cost_before = state.meta.costUsd
        tokens = 0
        cost_usd = 0.0
        interrupted = False
        try:
            handler = self._resolve_handler(node.type)
            graph_interrupt: GraphInterrupt | None = None
            with span(
                "node.execute",
                trace_id=state.meta.traceId,
                attributes={
                    "runId": state.meta.runId,
                    "workflowVersionId": state.meta.workflowVersionId,
                    "nodeId": node.id,
                    "nodeType": node.type,
                    "stepId": step_id,
                },
            ):
                try:
                    state = await handler(
                        self._ctx,
                        node,
                        state,
                        resume_decision=resume_decision,
                    )
                except GraphInterrupt as exc:
                    graph_interrupt = exc
            if graph_interrupt is not None:
                raise graph_interrupt
            state.meta.steps += 1
            executions[node.id] = occurrence + 1
            tokens = state.meta.tokens.total - tokens_before
            cost_usd = state.meta.costUsd - cost_before
            if self._ctx.on_step_complete:
                await self._ctx.on_step_complete()
        except GraphInterrupt:
            interrupted = True
            raise
        except RetryableError:
            interrupted = True
            raise
        except ProviderError as exc:
            if exc.retryable:
                interrupted = True
                raise RetryableError(str(exc)) from exc
            status = "failed"
            error = {"code": "PROVIDER_FAILED", "message": str(exc)}
            raise TerminalError(str(exc)) from exc
        except CanceledError:
            status = "canceled"
            error = {"code": "CANCELED", "message": "Run canceled"}
            raise
        except BudgetExceededError as exc:
            status = "failed"
            error = {"code": "HALTED_BUDGET", "message": str(exc)}
            raise
        except TerminalError as exc:
            status = "failed"
            error = {"code": "STEP_FAILED", "message": str(exc)}
            raise
        except Exception as exc:  # noqa: BLE001
            status = "failed"
            error = {"code": "STEP_FAILED", "message": str(exc)}
            raise TerminalError(str(exc)) from exc
        finally:
            if not interrupted:
                latency_ms = int((time.perf_counter() - started) * 1000)
                await self._ctx.emitter.emit(
                    run_id=state.meta.runId,
                    trace_id=state.meta.traceId,
                    event_type="step.finished",
                    data={
                        "stepId": step_id,
                        "nodeId": node.id,
                        "nodeType": node.type,
                        "name": node.label or node.id,
                        "attempt": occurrence + 1,
                        "status": status,
                        "tokens": tokens,
                        "costUsd": cost_usd,
                        "latencyMs": latency_ms,
                        **(
                            {"outputSummary": _compact_output(state.nodes[output_key])}
                            if status == "succeeded" and output_key in state.nodes
                            else {}
                        ),
                        **({"error": error} if error else {}),
                    },
                    dedup_key=(f"{state.meta.runId}:node:{node.id}:execution:{occurrence}:finished"),
                )
                state.runtime.get("activeStepIds", {}).pop(node.id, None)
        return state

    def _resolve_handler(self, node_type: str):
        from aios_runtime.executors import (
            agent,
            decision,
            human_approval,
            loop,
            parallel,
            team,
            tool,
            trigger,
        )

        mapping = {
            "trigger": trigger.execute,
            "agent": agent.execute,
            "team": team.execute,
            "decision": decision.execute,
            "loop": loop.execute,
            "parallel": parallel.execute,
            "human_approval": human_approval.execute,
            "tool": tool.execute,
        }
        if node_type not in mapping:
            raise TerminalError(f"Unsupported node type: {node_type}")
        return mapping[node_type]


def _compact_output(value: Any, max_characters: int = 8_192) -> Any:
    encoded = json.dumps(value, default=str, separators=(",", ":"))
    if len(encoded) <= max_characters:
        return value
    return {
        "truncated": True,
        "preview": encoded[:max_characters],
        "originalCharacters": len(encoded),
    }
