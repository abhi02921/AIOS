"""Checkpoint and replay boundary helpers."""

from __future__ import annotations

from typing import Any

SIDE_EFFECT_NODE_TYPES = frozenset({"tool", "agent", "team"})


def should_checkpoint_after_node(node_type: str) -> bool:
    """Every executable node checkpoints after completion in MVP."""
    return node_type != "trigger"


def is_replay_safe(state: dict[str, Any], node_id: str) -> bool:
    """True when a node already completed and side effects were recorded."""
    completed = state.get("runtime", {}).get("completedNodes", {})
    return node_id in completed


def side_effect_fingerprint(state: dict[str, Any], node_id: str) -> str | None:
    """Return stored tool fingerprint digest when present."""
    attempts = state.get("runtime", {}).get("attempts", {}).get(node_id, 0)
    key = f"{node_id}:{attempts}"
    fingerprints = state.get("runtime", {}).get("toolFingerprints", {})
    value = fingerprints.get(key)
    return str(value) if value is not None else None
