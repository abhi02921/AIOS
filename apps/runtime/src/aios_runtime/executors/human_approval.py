"""Human approval node with interrupt/resume."""

from __future__ import annotations

from datetime import UTC, datetime
from typing import Any

from jsonschema import Draft202012Validator
from langgraph.types import interrupt

from aios_runtime.errors import TerminalError
from aios_runtime.executors.context import ExecutionContext
from aios_runtime.models.contracts import GraphNode, RunState
from aios_runtime.state.condition import apply_input_mapping
from aios_runtime.state.run_state import output_key_for
from aios_runtime.uuid7 import new_uuid_v7


async def execute(
    ctx: ExecutionContext,
    node: GraphNode,
    state: RunState,
    *,
    resume_decision: dict[str, Any] | None = None,
) -> RunState:
    output_key = output_key_for(node.id, node.properties)
    present_payload = apply_input_mapping(node.properties.get("presentMapping"), state)
    step_id = state.runtime.get("activeStepIds", {}).get(node.id)
    if not isinstance(step_id, str):
        raise TerminalError(f"Approval node {node.id} has no active step.")

    approval_event = await ctx.emitter.emit(
        run_id=state.meta.runId,
        trace_id=state.meta.traceId,
        event_type="approval.requested",
        data={
            "approvalId": new_uuid_v7(),
            "stepId": step_id,
            "nodeId": node.id,
            "title": node.properties.get("title", "Approval required"),
            "instructions": node.properties.get("instructions"),
            "presentPayload": present_payload,
            "editableSchema": node.properties.get("editableSchema"),
        },
        dedup_key=f"{state.meta.runId}:approval:{node.id}:{step_id}",
    )
    approval_id = str(approval_event.data["approvalId"])
    await ctx.emitter.emit(
        run_id=state.meta.runId,
        trace_id=state.meta.traceId,
        event_type="run.status_changed",
        data={"status": "awaiting_approval", "previousStatus": "running"},
        dedup_key=f"{state.meta.runId}:approval:{approval_id}:awaiting",
    )

    decision_payload = (
        resume_decision
        if resume_decision is not None
        else interrupt(
            {
                "approvalId": approval_id,
                "nodeId": node.id,
                "presentPayload": present_payload,
            }
        )
    )
    if not isinstance(decision_payload, dict):
        decision_payload = {}

    if decision_payload.get("approvalId") not in {None, approval_id}:
        raise TerminalError("Approval decision does not match the active approval.")
    action = decision_payload.get("action", "approve")
    if action not in {"approve", "reject", "edit"}:
        raise TerminalError(f"Unsupported approval action: {action}")
    edited = decision_payload.get("editedPayload")
    comment = decision_payload.get("comment")
    merged_payload = dict(present_payload)
    if action == "edit":
        if not isinstance(edited, dict):
            raise TerminalError("editedPayload is required for edit action.")
        editable_schema = node.properties.get("editableSchema")
        if isinstance(editable_schema, dict):
            errors = sorted(
                Draft202012Validator(editable_schema).iter_errors(edited),
                key=lambda item: list(item.path),
            )
            if errors:
                detail = "; ".join(error.message for error in errors)
                raise TerminalError(f"Edited approval payload is invalid: {detail}")
        merged_payload.update(edited)

    route = "approved" if action in {"approve", "edit"} else "rejected"
    state.nodes[output_key] = {
        "decision": action,
        "comment": comment,
        "editedPayload": edited,
        "presentPayload": merged_payload,
        "decidedAt": datetime.now(UTC).isoformat(),
    }
    state.runtime.setdefault("lastRoutes", {})[node.id] = route
    state.runtime["lastRoute"] = route
    return state
