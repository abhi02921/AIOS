"""Loop node executor."""

from __future__ import annotations

from typing import Any

from aios_runtime.errors import TerminalError
from aios_runtime.executors.context import ExecutionContext
from aios_runtime.models.contracts import GraphNode, RunState
from aios_runtime.state.condition import evaluate_condition
from aios_runtime.state.run_state import output_key_for


async def execute(
    _ctx: ExecutionContext,
    node: GraphNode,
    state: RunState,
    *,
    resume_decision: dict[str, Any] | None = None,
) -> RunState:
    counters = state.meta.loopCounters
    current = counters.get(node.id, 0)
    max_iterations = int(node.properties.get("maxIterations", 1))
    mode = node.properties.get("mode", "count")

    should_iterate = False
    if mode == "count":
        target = int(node.properties.get("count", 1))
        should_iterate = current < min(target, max_iterations)
    elif mode == "while":
        condition = node.properties.get("whileCondition")
        should_iterate = current < max_iterations and (evaluate_condition(condition, state) if condition else False)
    else:
        raise TerminalError(f"Unsupported loop mode: {mode}")

    route = "iterate" if should_iterate else "exit"
    if should_iterate:
        counters[node.id] = current + 1

    output_key = output_key_for(node.id, node.properties)
    state.nodes[output_key] = {"iteration": counters.get(node.id, current), "route": route}
    state.runtime.setdefault("lastRoutes", {})[node.id] = route
    state.runtime["lastRoute"] = route
    return state
