"""RunState helpers and reducers."""

from __future__ import annotations

from datetime import UTC, datetime
from typing import Any

from aios_runtime.models.contracts import Guardrails, RunMeta, RunState, TokenUsage
from aios_runtime.uuid7 import new_uuid_v7


def fresh_meta(
    *,
    run_id: str,
    workflow_version_id: str,
    trace_id: str,
    guardrails: Guardrails | None = None,
) -> RunMeta:
    return RunMeta(
        runId=run_id,
        workflowVersionId=workflow_version_id,
        schemaVersion="1.0",
        startedAt=datetime.now(UTC).isoformat(),
        steps=0,
        tokens=TokenUsage(),
        costUsd=0.0,
        traceId=trace_id,
        loopCounters={},
        sessionMemory={},
    )


def merge_nodes(existing: dict[str, Any], update: dict[str, Any]) -> dict[str, Any]:
    merged = dict(existing)
    merged.update(update)
    return merged


def output_key_for(node_id: str, properties: dict[str, Any]) -> str:
    output_key = properties.get("outputKey")
    return str(output_key) if output_key else node_id


def new_step_id() -> str:
    return new_uuid_v7()


def state_dict(state: RunState) -> dict[str, Any]:
    return state.model_dump()
