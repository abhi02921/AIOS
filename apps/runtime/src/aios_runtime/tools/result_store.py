"""Durable tool-result cache for replay-safe node execution."""

from __future__ import annotations

import json
from enum import StrEnum
from typing import Any

from redis.asyncio import Redis

from aios_runtime.config import Settings
from aios_runtime.errors import RetryableError, TerminalError


class ToolReplayStatus(StrEnum):
    PENDING = "pending"
    COMPLETED = "completed"


class ToolResultStore:
    def __init__(self, redis: Redis, settings: Settings) -> None:
        self._redis = redis
        self._settings = settings

    async def claim(
        self,
        fingerprint: str,
        *,
        allow_pending_retry: bool = False,
    ) -> dict[str, Any] | None:
        pending = self._encode({"status": ToolReplayStatus.PENDING})
        try:
            claimed = await self._redis.set(
                self._key(fingerprint),
                pending,
                nx=True,
                ex=self._settings.event_dedup_ttl_seconds,
            )
            if claimed:
                return None
            encoded = await self._redis.get(self._key(fingerprint))
        except Exception as exc:  # noqa: BLE001
            raise RetryableError(f"Unable to claim tool replay result: {exc}") from exc
        if encoded is None:
            raise RetryableError("Tool replay claim disappeared before it could be read.")

        value = self._decode(encoded)
        status = value.get("status")
        if status == ToolReplayStatus.PENDING:
            if allow_pending_retry:
                return None
            raise TerminalError(
                "Tool execution outcome is unknown after an interrupted attempt; "
                "refusing to repeat a possible side effect.",
            )
        if status == ToolReplayStatus.COMPLETED:
            result = value.get("result")
            if not isinstance(result, dict):
                raise TerminalError("Completed tool replay entry has no object result.")
            return result
        return value

    async def put(self, fingerprint: str, result: dict[str, Any]) -> None:
        try:
            await self._redis.set(
                self._key(fingerprint),
                self._encode(
                    {
                        "status": ToolReplayStatus.COMPLETED,
                        "result": result,
                    },
                ),
                ex=self._settings.event_dedup_ttl_seconds,
            )
        except Exception as exc:  # noqa: BLE001
            raise RetryableError(f"Unable to persist tool replay result: {exc}") from exc

    def _key(self, fingerprint: str) -> str:
        return f"{self._settings.redis_tool_result_prefix}{fingerprint}"

    @staticmethod
    def _encode(value: dict[str, Any]) -> str:
        return json.dumps(value, separators=(",", ":"), sort_keys=True)

    @staticmethod
    def _decode(encoded: str | bytes) -> dict[str, Any]:
        if isinstance(encoded, bytes):
            encoded = encoded.decode()
        try:
            value = json.loads(encoded)
        except (TypeError, json.JSONDecodeError) as exc:
            raise TerminalError("Stored tool replay result is not valid JSON.") from exc
        if not isinstance(value, dict):
            raise TerminalError("Stored tool replay result must be an object.")
        return value
