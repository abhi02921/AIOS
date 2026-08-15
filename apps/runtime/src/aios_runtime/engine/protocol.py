"""Orchestration engine protocol."""

from __future__ import annotations

from typing import Any, Protocol

from aios_runtime.models.contracts import ApprovalDecision, GraphSpec, ResolvedSpec, RunState


class ExecutionPlan:
    def __init__(self, compiled: Any, spec: GraphSpec, resolved: ResolvedSpec) -> None:
        self.compiled = compiled
        self.spec = spec
        self.resolved = resolved


class OrchestrationEngine(Protocol):
    def compile(self, resolved: ResolvedSpec) -> ExecutionPlan: ...

    async def start(self, plan: ExecutionPlan, inputs: dict, run_id: str, trace_id: str) -> RunState: ...

    async def resume(self, run_id: str, decision: ApprovalDecision) -> RunState: ...

    async def cancel(self, run_id: str) -> None: ...

    async def get_state(self, run_id: str) -> RunState | None: ...
