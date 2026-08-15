"""Agent node executor."""

from __future__ import annotations

import asyncio
from typing import Any

from aios_runtime.errors import ProviderError, TerminalError
from aios_runtime.executors.context import ExecutionContext
from aios_runtime.harness.agent_harness import AgentHarness
from aios_runtime.models.contracts import GraphNode, RunState
from aios_runtime.state.condition import apply_input_mapping
from aios_runtime.state.run_state import output_key_for


async def execute(
    ctx: ExecutionContext,
    node: GraphNode,
    state: RunState,
    *,
    resume_decision: dict[str, Any] | None = None,
) -> RunState:
    agent_ref = node.properties.get("agentRef") or {}
    agent_id = str(agent_ref.get("agentId") or "")
    snapshot = ctx.resolved_spec.agentPins.get(agent_id)
    if snapshot is None:
        raise TerminalError(f"Agent pin missing for {agent_id}")

    user_input = apply_input_mapping(node.properties.get("inputMapping"), state)
    if node.properties.get("promptOverride"):
        snapshot = snapshot.model_copy(update={"systemPrompt": node.properties["promptOverride"]})

    harness = AgentHarness(snapshot=snapshot, router=ctx.router, tools=ctx.tools)
    memory_key = output_key_for(node.id, node.properties)
    try:
        async with asyncio.timeout(snapshot.timeoutSeconds):
            result = await harness.run(
                state=state,
                memory_key=memory_key,
                user_input=user_input,
            )
    except TimeoutError as exc:
        raise ProviderError(
            f"Agent {agent_id} timed out.",
            retryable=True,
        ) from exc
    state.nodes[memory_key] = result.output
    ctx.guardrails.record_usage(state, tokens=result.tokens, cost_usd=result.cost_usd)
    state.runtime["lastRoute"] = "default"
    return state
