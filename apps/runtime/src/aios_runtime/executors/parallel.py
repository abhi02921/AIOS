"""Parallel fan-out/join executor."""

from __future__ import annotations

import asyncio
from typing import Any

from aios_runtime.errors import TerminalError
from aios_runtime.executors.base import NodeRunner
from aios_runtime.executors.context import ExecutionContext
from aios_runtime.models.contracts import GraphNode, RunState
from aios_runtime.state.run_state import output_key_for


async def execute(
    ctx: ExecutionContext,
    node: GraphNode,
    state: RunState,
    *,
    resume_decision: dict[str, Any] | None = None,
) -> RunState:
    branches = node.properties.get("branches") or []
    join_node_id = node.properties.get("joinNodeId")
    if not join_node_id:
        raise TerminalError("Parallel node requires joinNodeId.")

    node_map = {item.id: item for item in ctx.resolved_spec.graphSpec.nodes}
    edges = ctx.resolved_spec.graphSpec.edges
    runner = NodeRunner(ctx)

    async def run_branch(branch_id: str) -> tuple[str, RunState]:
        branch_state = state.model_copy(deep=True)
        current_ids = [edge.target for edge in edges if edge.source == node.id and edge.sourceHandle == branch_id]
        visited: set[str] = set()
        while current_ids:
            next_ids: list[str] = []
            for current_id in current_ids:
                if current_id in visited or current_id == join_node_id:
                    continue
                visited.add(current_id)
                branch_node = node_map.get(current_id)
                if branch_node is None:
                    raise TerminalError(f"Unknown branch node {current_id}")
                branch_state = await runner.run_node(branch_node, branch_state)
                if ctx.is_canceled(branch_state.meta.runId):
                    raise TerminalError("Branch canceled.")
                for edge in edges:
                    if edge.source != current_id:
                        continue
                    if branch_node.type in {"decision", "loop", "human_approval"}:
                        route = branch_state.runtime.get("lastRoutes", {}).get(current_id)
                        if edge.sourceHandle == route:
                            next_ids.append(edge.target)
                    elif edge.sourceHandle in (None, "default"):
                        next_ids.append(edge.target)
            current_ids = next_ids
        return branch_id, branch_state

    tasks = [asyncio.create_task(run_branch(str(branch["id"]))) for branch in branches]
    failure_policy = node.properties.get("failurePolicy", "fail_fast")
    join_policy = node.properties.get("joinPolicy", "all")
    branch_states: dict[str, RunState] = {}
    branch_errors: dict[str, str] = {}

    if join_policy == "any":
        pending = set(tasks)
        while pending and not branch_states:
            done, pending = await asyncio.wait(
                pending,
                return_when=asyncio.FIRST_COMPLETED,
            )
            for task in done:
                try:
                    branch_id, branch_state = task.result()
                    branch_states[branch_id] = branch_state
                except Exception as exc:  # noqa: BLE001
                    if failure_policy == "fail_fast":
                        for remaining in pending:
                            remaining.cancel()
                        raise
                    branch_errors[f"failed-{len(branch_errors) + 1}"] = str(exc)
        for task in pending:
            task.cancel()
        if pending:
            await asyncio.gather(*pending, return_exceptions=True)
    elif join_policy == "all":
        results = await asyncio.gather(*tasks, return_exceptions=True)
        for index, result in enumerate(results):
            branch_id = str(branches[index]["id"])
            if isinstance(result, BaseException):
                if failure_policy == "fail_fast":
                    raise result
                branch_errors[branch_id] = str(result)
                continue
            completed_branch_id, branch_state = result
            branch_states[completed_branch_id] = branch_state
    else:
        raise TerminalError(f"Unsupported parallel join policy: {join_policy}")

    if not branch_states and branch_errors:
        raise TerminalError(
            "All parallel branches failed: "
            + "; ".join(f"{branch_id}: {message}" for branch_id, message in branch_errors.items())
        )

    _merge_branch_states(state, branch_states)
    ctx.guardrails.before_step(state)
    output_key = output_key_for(node.id, node.properties)
    state.nodes[output_key] = {
        "branches": list(branch_states.keys()),
        **({"errors": branch_errors} if branch_errors else {}),
    }
    state.runtime["lastRoute"] = "default"
    return state


def _merge_branch_states(
    state: RunState,
    branch_states: dict[str, RunState],
) -> None:
    initial_nodes = dict(state.nodes)
    changed_node_keys: set[str] = set()
    for branch_state in branch_states.values():
        for key, value in branch_state.nodes.items():
            if key in initial_nodes and value == initial_nodes[key]:
                continue
            if key in changed_node_keys:
                raise TerminalError(f"Parallel branch output key collision: {key}")
            changed_node_keys.add(key)
            state.nodes[key] = value

    _merge_runtime_counters(state, branch_states, "nodeExecutions")
    _merge_runtime_maps(state, branch_states, "toolFingerprints")
    _merge_runtime_maps(state, branch_states, "lastRoutes")
    _merge_meta(state, branch_states)


def _merge_runtime_counters(
    state: RunState,
    branch_states: dict[str, RunState],
    key: str,
) -> None:
    baseline = state.runtime.get(key, {})
    if not isinstance(baseline, dict):
        baseline = {}
    merged = dict(baseline)
    changed: set[str] = set()
    for branch_state in branch_states.values():
        branch_values = branch_state.runtime.get(key, {})
        if not isinstance(branch_values, dict):
            continue
        for item_key, raw_value in branch_values.items():
            value = int(raw_value)
            base_value = int(baseline.get(item_key, 0))
            if value == base_value:
                continue
            if item_key in changed or value < base_value:
                raise TerminalError(
                    f"Parallel branches modified the same runtime counter: {item_key}",
                )
            changed.add(item_key)
            merged[item_key] = value
    state.runtime[key] = merged


def _merge_runtime_maps(
    state: RunState,
    branch_states: dict[str, RunState],
    key: str,
) -> None:
    baseline = state.runtime.get(key, {})
    if not isinstance(baseline, dict):
        baseline = {}
    merged = dict(baseline)
    changed: set[str] = set()
    for branch_state in branch_states.values():
        branch_values = branch_state.runtime.get(key, {})
        if not isinstance(branch_values, dict):
            continue
        for item_key, value in branch_values.items():
            if item_key in baseline and value == baseline[item_key]:
                continue
            if item_key in changed:
                raise TerminalError(
                    f"Parallel branches modified the same runtime value: {item_key}",
                )
            changed.add(item_key)
            merged[item_key] = value
    state.runtime[key] = merged


def _merge_meta(
    state: RunState,
    branch_states: dict[str, RunState],
) -> None:
    baseline_steps = state.meta.steps
    baseline_prompt = state.meta.tokens.prompt
    baseline_completion = state.meta.tokens.completion
    baseline_total = state.meta.tokens.total
    baseline_cost = state.meta.costUsd

    state.meta.steps += sum(
        branch.meta.steps - baseline_steps for branch in branch_states.values()
    )
    state.meta.tokens.prompt += sum(
        branch.meta.tokens.prompt - baseline_prompt for branch in branch_states.values()
    )
    state.meta.tokens.completion += sum(
        branch.meta.tokens.completion - baseline_completion for branch in branch_states.values()
    )
    state.meta.tokens.total += sum(
        branch.meta.tokens.total - baseline_total for branch in branch_states.values()
    )
    state.meta.costUsd += sum(
        branch.meta.costUsd - baseline_cost for branch in branch_states.values()
    )

    _merge_meta_map(state.meta.loopCounters, branch_states, "loopCounters")
    _merge_session_memory(state, branch_states)


def _merge_meta_map(
    target: dict[str, int],
    branch_states: dict[str, RunState],
    attribute: str,
) -> None:
    baseline = dict(target)
    changed: set[str] = set()
    for branch_state in branch_states.values():
        branch_values = getattr(branch_state.meta, attribute)
        for key, value in branch_values.items():
            if key in baseline and value == baseline[key]:
                continue
            if key in changed:
                raise TerminalError(
                    f"Parallel branches modified the same metadata value: {key}",
                )
            changed.add(key)
            target[key] = value


def _merge_session_memory(
    state: RunState,
    branch_states: dict[str, RunState],
) -> None:
    baseline = {
        key: list(messages)
        for key, messages in state.meta.sessionMemory.items()
    }
    changed: set[str] = set()
    for branch_state in branch_states.values():
        for key, messages in branch_state.meta.sessionMemory.items():
            base_messages = baseline.get(key, [])
            if messages == base_messages:
                continue
            if messages[: len(base_messages)] != base_messages or key in changed:
                raise TerminalError(
                    f"Parallel branches modified the same session memory: {key}",
                )
            changed.add(key)
            state.meta.sessionMemory[key] = list(messages)
