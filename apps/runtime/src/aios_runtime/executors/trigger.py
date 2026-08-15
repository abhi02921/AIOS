"""Trigger node executor."""

from __future__ import annotations

from typing import Any

from jsonschema import Draft202012Validator

from aios_runtime.errors import TerminalError
from aios_runtime.executors.context import ExecutionContext
from aios_runtime.models.contracts import GraphNode, RunState


async def execute(
    _ctx: ExecutionContext,
    node: GraphNode,
    state: RunState,
    *,
    resume_decision: dict[str, Any] | None = None,
) -> RunState:
    schema = node.properties.get("inputSchema") or {"type": "object"}
    validator = Draft202012Validator(schema)
    errors = sorted(validator.iter_errors(state.input), key=lambda err: err.path)
    if errors:
        raise TerminalError(f"Trigger input validation failed: {errors[0].message}")
    state.nodes[node.id] = {"validated": True, "input": state.input}
    state.runtime["lastRoute"] = "default"
    return state
