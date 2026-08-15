"""Team node executor."""

from __future__ import annotations

import json
from typing import Any

from aios_runtime.errors import TerminalError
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
    team_ref = node.properties.get("teamRef") or {}
    team_id = str(team_ref.get("teamId") or "")
    snapshot = ctx.resolved_spec.teamSnapshots.get(team_id)
    if snapshot is None:
        raise TerminalError(f"Team snapshot missing for {team_id}")

    mode = node.properties.get("mode", "sequential")
    user_input = apply_input_mapping(node.properties.get("inputMapping"), state)
    memory_key = output_key_for(node.id, node.properties)
    outputs: list[dict[str, Any]] = []

    members = sorted(snapshot.members, key=lambda member: member.position)
    if not members:
        raise TerminalError(f"Team {team_id} has no members.")
    if mode == "sequential":
        for member in members:
            agent_snapshot = _member_pin(ctx, member.agentId)
            harness = AgentHarness(snapshot=agent_snapshot, router=ctx.router, tools=ctx.tools)
            result = await harness.run(
                state=state,
                memory_key=f"{memory_key}:{member.roleInTeam}",
                user_input={**user_input, "role": member.roleInTeam},
            )
            outputs.append(result.output)
            ctx.guardrails.record_usage(state, tokens=result.tokens, cost_usd=result.cost_usd)
    elif mode in {"dynamic", "supervisor"}:
        supervisor_cfg = node.properties.get("supervisorConfig") or snapshot.supervisorConfig
        max_turns = int(supervisor_cfg.get("maxTurns", 4))
        retry_max = int(supervisor_cfg.get("retryMax", 1))
        supervisor_id = supervisor_cfg.get("agentId") or supervisor_cfg.get("agentVersionId")
        supervisor = None
        if isinstance(supervisor_id, str):
            supervisor = ctx.resolved_spec.agentPins.get(supervisor_id) or _find_by_version(ctx, supervisor_id)
        turns = 0
        cursor = 0
        while turns < max_turns:
            member = members[cursor]
            agent_snapshot = _member_pin(ctx, member.agentId)
            if retry_max >= 0:
                agent_snapshot = agent_snapshot.model_copy(update={"retryMax": retry_max})
            harness = AgentHarness(snapshot=agent_snapshot, router=ctx.router, tools=ctx.tools)
            result = await harness.run(
                state=state,
                memory_key=f"{memory_key}:{member.roleInTeam}:{turns}",
                user_input={**user_input, "role": member.roleInTeam, "turn": turns},
            )
            outputs.append(result.output)
            ctx.guardrails.record_usage(state, tokens=result.tokens, cost_usd=result.cost_usd)
            turns += 1
            if supervisor is None:
                cursor = (cursor + 1) % len(members)
                continue

            supervisor_harness = AgentHarness(
                snapshot=supervisor,
                router=ctx.router,
                tools=ctx.tools,
                max_turns=1,
            )
            supervisor_result = await supervisor_harness.run(
                state=state,
                memory_key=f"{memory_key}:supervisor:{turns}",
                user_input={
                    **user_input,
                    "instruction": ("Return JSON with finish:boolean and optionally nextAgentId or nextRole."),
                    "availableMembers": [
                        {
                            "agentId": item.agentId,
                            "role": item.roleInTeam,
                        }
                        for item in members
                    ],
                    "memberOutputs": outputs,
                },
            )
            ctx.guardrails.record_usage(
                state,
                tokens=supervisor_result.tokens,
                cost_usd=supervisor_result.cost_usd,
            )
            decision = _parse_supervisor_decision(
                supervisor_result.output.get("content"),
            )
            if decision.get("finish") is True:
                break
            next_agent_id = decision.get("nextAgentId")
            next_role = decision.get("nextRole")
            selected = next(
                (
                    index
                    for index, item in enumerate(members)
                    if item.agentId == next_agent_id or item.roleInTeam == next_role
                ),
                None,
            )
            cursor = selected if selected is not None else (cursor + 1) % len(members)
    else:
        raise TerminalError(f"Unsupported team mode: {mode}")

    state.nodes[memory_key] = {"members": outputs}
    state.runtime["lastRoute"] = "default"
    return state


def _member_pin(ctx: ExecutionContext, agent_id: str):
    snapshot = ctx.resolved_spec.agentPins.get(agent_id)
    if snapshot is None:
        raise TerminalError(f"Agent pin missing for team member {agent_id}")
    return snapshot


def _find_by_version(ctx: ExecutionContext, agent_version_id: str):
    for snapshot in ctx.resolved_spec.agentPins.values():
        if snapshot.agentVersionId == agent_version_id:
            return snapshot
    raise TerminalError(f"Supervisor agent version {agent_version_id} not found.")


def _parse_supervisor_decision(content: Any) -> dict[str, Any]:
    if not isinstance(content, str) or not content.strip():
        return {}
    try:
        parsed = json.loads(content)
    except json.JSONDecodeError:
        return {"finish": content.strip().lower() == "finish"}
    if not isinstance(parsed, dict):
        return {}
    response = parsed.get("response")
    if isinstance(response, str):
        try:
            nested = json.loads(response)
        except json.JSONDecodeError:
            return parsed
        if isinstance(nested, dict):
            return nested
    return parsed
