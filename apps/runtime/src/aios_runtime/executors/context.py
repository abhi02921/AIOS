"""Shared execution context for node handlers."""

from __future__ import annotations

import asyncio
from collections.abc import Callable, Coroutine
from dataclasses import dataclass, field
from typing import Any

from aios_runtime.events.emitter import EventEmitter
from aios_runtime.harness.guardrails import GuardrailsEngine
from aios_runtime.lease import LeaseHandle, RunLeaseManager
from aios_runtime.models.contracts import ResolvedSpec
from aios_runtime.router.model_router import ModelRouter
from aios_runtime.tools.registry import ToolRegistry
from aios_runtime.tools.result_store import ToolResultStore


@dataclass
class ExecutionContext:
    resolved_spec: ResolvedSpec
    emitter: EventEmitter
    router: ModelRouter
    tools: ToolRegistry
    guardrails: GuardrailsEngine
    lease_manager: RunLeaseManager
    tool_results: ToolResultStore | None = None
    checkpointer: Any = None
    lease_handle: LeaseHandle | None = None
    cancel_flags: dict[str, asyncio.Event] = field(default_factory=dict)
    processed_job_ids: set[str] = field(default_factory=set)
    on_step_complete: Callable[[], Coroutine[Any, Any, None]] | None = None

    def is_canceled(self, run_id: str) -> bool:
        event = self.cancel_flags.get(run_id)
        return event.is_set() if event else False

    def register_cancel(self, run_id: str) -> asyncio.Event:
        return self.cancel_flags.setdefault(run_id, asyncio.Event())

    def mark_canceled(self, run_id: str) -> None:
        self.register_cancel(run_id).set()
