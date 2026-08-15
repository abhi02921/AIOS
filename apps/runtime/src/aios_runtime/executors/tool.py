"""Tool node executor with side-effect deduplication."""

from __future__ import annotations

import hashlib
import json
from typing import Any

from aios_runtime.errors import TerminalError, ToolError
from aios_runtime.executors.context import ExecutionContext
from aios_runtime.models.contracts import GraphNode, RunState
from aios_runtime.state.condition import apply_input_mapping, render_value
from aios_runtime.state.run_state import output_key_for

_HTTP_REQUEST_TOOL_KEY = "http_request"
_IDEMPOTENCY_HEADER = "Idempotency-Key"


async def execute(
    ctx: ExecutionContext,
    node: GraphNode,
    state: RunState,
    *,
    resume_decision: dict[str, Any] | None = None,
) -> RunState:
    tool_id = node.properties.get("toolId") or node.properties.get("toolRef", {}).get("toolId")
    snapshot = ctx.resolved_spec.toolSnapshots.get(tool_id)
    if snapshot is None:
        raise TerminalError(
            f"Tool snapshot missing for {tool_id}",
        )

    inputs = apply_input_mapping(node.properties.get("inputMapping"), state)
    rendered_config = render_value(
        node.properties.get("config", {}),
        state,
    )
    config = {**snapshot.config, **rendered_config, **inputs}
    occurrence = int(
        state.runtime.get("nodeExecutions", {}).get(node.id, 0),
    )
    fingerprint_key = f"{node.id}:{occurrence}"
    fingerprints = state.runtime.setdefault("toolFingerprints", {})
    digest = hashlib.sha256(json.dumps(config, sort_keys=True, default=str).encode()).hexdigest()
    output_key = output_key_for(node.id, node.properties)
    replay_fingerprint = hashlib.sha256(
        (f"{state.meta.runId}:{node.id}:{occurrence}:{digest}").encode(),
    ).hexdigest()
    if fingerprints.get(fingerprint_key) == digest and output_key in state.nodes:
        state.runtime["lastRoute"] = "default"
        return state

    if ctx.tool_results is not None:
        cached_result = await ctx.tool_results.claim(
            replay_fingerprint,
            allow_pending_retry=snapshot.key == _HTTP_REQUEST_TOOL_KEY,
        )
        if cached_result is not None:
            fingerprints[fingerprint_key] = digest
            state.nodes[output_key] = cached_result
            state.runtime["lastRoute"] = "default"
            return state

    if snapshot.key == _HTTP_REQUEST_TOOL_KEY:
        headers = dict(config.get("headers") or {})
        headers.setdefault(_IDEMPOTENCY_HEADER, replay_fingerprint)
        config["headers"] = headers

    try:
        result = await ctx.tools.invoke(snapshot.model_copy(update={"config": config}), inputs)
    except ToolError:
        raise
    except Exception as exc:  # noqa: BLE001
        raise TerminalError(str(exc)) from exc

    if ctx.tool_results is not None:
        await ctx.tool_results.put(replay_fingerprint, result)
    fingerprints[fingerprint_key] = digest
    state.nodes[output_key] = result
    state.runtime["lastRoute"] = "default"
    return state
