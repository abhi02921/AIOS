"""Run-scoped session memory."""

from __future__ import annotations

from typing import Any

from aios_runtime.models.contracts import RunState, SessionMessage


class RunScopedMemory:
    def __init__(self, state: RunState, memory_key: str) -> None:
        self._state = state
        self._memory_key = memory_key

    def get_messages(self) -> list[SessionMessage]:
        raw = self._state.meta.sessionMemory.get(self._memory_key, [])
        return [SessionMessage.model_validate(item) for item in raw]

    def append(self, message: SessionMessage) -> None:
        messages: list[dict[str, Any]] = self._state.meta.sessionMemory.setdefault(self._memory_key, [])
        messages.append(message.model_dump())

    def replace(self, messages: list[SessionMessage]) -> None:
        self._state.meta.sessionMemory[self._memory_key] = [message.model_dump() for message in messages]
