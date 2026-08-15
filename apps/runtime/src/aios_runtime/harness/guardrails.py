"""Run guardrails and budget enforcement."""

from __future__ import annotations

import time
from dataclasses import dataclass

from aios_runtime.errors import BudgetExceededError
from aios_runtime.models.contracts import Guardrails, RunState, TokenUsage


@dataclass(frozen=True)
class GuardrailLimits:
    max_steps: int
    max_tokens: int
    max_cost_usd: float
    max_seconds: int


class GuardrailsEngine:
    def __init__(self, limits: GuardrailLimits) -> None:
        self._limits = limits
        self._started_at = time.monotonic()

    @classmethod
    def from_guardrails(cls, workflow: Guardrails | None, defaults: GuardrailLimits) -> GuardrailsEngine:
        return cls(
            GuardrailLimits(
                max_steps=workflow.maxSteps if workflow and workflow.maxSteps else defaults.max_steps,
                max_tokens=workflow.maxTokens if workflow and workflow.maxTokens else defaults.max_tokens,
                max_cost_usd=(
                    workflow.maxCostUsd if workflow and workflow.maxCostUsd is not None else defaults.max_cost_usd
                ),
                max_seconds=workflow.maxSeconds if workflow and workflow.maxSeconds else defaults.max_seconds,
            )
        )

    def before_step(self, state: RunState) -> None:
        elapsed = time.monotonic() - self._started_at
        if state.meta.steps >= self._limits.max_steps:
            raise BudgetExceededError("Maximum step count exceeded.")
        if state.meta.tokens.total >= self._limits.max_tokens:
            raise BudgetExceededError("Maximum token budget exceeded.")
        if state.meta.costUsd >= self._limits.max_cost_usd:
            raise BudgetExceededError("Maximum cost budget exceeded.")
        if elapsed >= self._limits.max_seconds:
            raise BudgetExceededError("Maximum runtime exceeded.")

    def record_usage(self, state: RunState, *, tokens: TokenUsage, cost_usd: float) -> None:
        state.meta.tokens.prompt += tokens.prompt
        state.meta.tokens.completion += tokens.completion
        state.meta.tokens.total += tokens.total
        state.meta.costUsd += cost_usd
        self.before_step(state)
