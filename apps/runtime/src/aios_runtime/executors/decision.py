"""Decision node executor."""

from __future__ import annotations

from typing import Any

from aios_runtime.executors.context import ExecutionContext
from aios_runtime.models.contracts import GraphNode, RunState
from aios_runtime.state.condition import evaluate_condition


async def execute(
    _ctx: ExecutionContext,
    node: GraphNode,
    state: RunState,
    *,
    resume_decision: dict[str, Any] | None = None,
) -> RunState:
    route = node.properties.get("defaultHandle", "default")
    for item in node.properties.get("conditions", []):
        when = item.get("when") or item.get("condition")
        if when and evaluate_condition(when, state):
            route = item["id"]
            break
    state.runtime.setdefault("lastRoutes", {})[node.id] = route
    state.runtime["lastRoute"] = route
    state.nodes[node.id] = {"route": route}
    return state
