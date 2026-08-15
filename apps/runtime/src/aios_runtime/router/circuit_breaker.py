"""Per-provider circuit breaker."""

from __future__ import annotations

import time
from dataclasses import dataclass


@dataclass
class CircuitState:
    failures: int = 0
    opened_until: float = 0.0


class CircuitBreaker:
    def __init__(self, *, failure_threshold: int = 5, cooldown_seconds: float = 30.0) -> None:
        self._failure_threshold = failure_threshold
        self._cooldown_seconds = cooldown_seconds
        self._states: dict[str, CircuitState] = {}

    def allow(self, provider: str) -> bool:
        state = self._states.setdefault(provider, CircuitState())
        return time.monotonic() >= state.opened_until

    def record_success(self, provider: str) -> None:
        self._states[provider] = CircuitState()

    def record_failure(self, provider: str) -> None:
        state = self._states.setdefault(provider, CircuitState())
        state.failures += 1
        if state.failures >= self._failure_threshold:
            state.opened_until = time.monotonic() + self._cooldown_seconds
