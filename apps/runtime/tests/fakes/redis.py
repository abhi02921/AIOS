"""In-memory Redis Streams fake for tests."""

from __future__ import annotations

import json
from collections import defaultdict
from typing import Any


class FakeRedis:
    def __init__(self) -> None:
        self.streams: dict[str, list[tuple[str, dict[str, str]]]] = defaultdict(list)
        self.groups: dict[str, set[str]] = defaultdict(set)
        self.counters: dict[str, int] = {}
        self.kv: dict[str, str] = {}
        self.pending: dict[str, dict[str, dict[str, str]]] = defaultdict(dict)
        self.delivery_counts: dict[str, int] = {}
        self._seq = 0
        self.pubsub_messages: list[dict[str, Any]] = []

    async def ping(self) -> bool:
        return True

    async def set(
        self,
        key: str,
        value: str,
        nx: bool = False,
        px: int | None = None,
        ex: int | None = None,
    ) -> bool | None:
        if nx and key in self.kv:
            return None
        self.kv[key] = value
        return True

    async def get(self, key: str) -> str | None:
        return self.kv.get(key)

    async def delete(self, key: str) -> None:
        self.kv.pop(key, None)

    async def pexpire(self, key: str, _ms: int) -> bool:
        return key in self.kv

    async def eval(self, script: str, numkeys: int, *values: str) -> Any:
        keys = values[:numkeys]
        args = values[numkeys:]
        if "aios:event:emit" in script:
            sequence_key, stream, dedup_key = keys
            dedup_enabled = args[0] == "1"
            if dedup_enabled and dedup_key in self.kv:
                return self.kv[dedup_key]
            sequence = await self.incr(sequence_key)
            payload = json.loads(args[1])
            payload["sequence"] = sequence
            encoded = json.dumps(payload, separators=(",", ":"))
            await self.xadd(stream, {"payload": encoded})
            if dedup_enabled:
                self.kv[dedup_key] = encoded
            return encoded
        if "aios:lease:renew" in script:
            key = keys[0]
            if self.kv.get(key) != args[0]:
                return 0
            return 1 if await self.pexpire(key, int(args[1])) else 0
        if "aios:lease:release" in script:
            key = keys[0]
            if self.kv.get(key) != args[0]:
                return 0
            await self.delete(key)
            return 1
        raise NotImplementedError("Unsupported fake Redis script")

    async def incr(self, key: str) -> int:
        self.counters[key] = self.counters.get(key, 0) + 1
        return self.counters[key]

    async def xgroup_create(self, stream: str, group: str, id: str = "0", mkstream: bool = False) -> None:
        if mkstream and stream not in self.streams:
            self.streams[stream] = []
        self.groups[f"{stream}:{group}"].add(group)

    async def xadd(self, stream: str, fields: dict[str, str]) -> str:
        self._seq += 1
        entry_id = f"{self._seq}-0"
        self.streams[stream].append((entry_id, fields))
        return entry_id

    async def xreadgroup(
        self,
        group: str,
        consumer: str,
        streams: dict[str, str],
        count: int = 1,
        block: int | None = None,
    ) -> list[tuple[str, list[tuple[str, dict[str, str]]]]]:
        output: list[tuple[str, list[tuple[str, dict[str, str]]]]] = []
        for stream, marker in streams.items():
            if marker != ">":
                continue
            entries = self.streams.get(stream, [])
            delivered = [
                (entry_id, fields) for entry_id, fields in entries if entry_id not in self.pending[f"{stream}:{group}"]
            ][:count]
            for entry_id, fields in delivered:
                self.pending[f"{stream}:{group}"][entry_id] = fields
                self.delivery_counts[entry_id] = self.delivery_counts.get(entry_id, 0) + 1
            if delivered:
                output.append((stream, delivered))
        return output

    async def xack(self, stream: str, group: str, entry_id: str) -> int:
        self.pending[f"{stream}:{group}"].pop(entry_id, None)
        return 1

    async def xautoclaim(
        self,
        stream: str,
        group: str,
        consumer: str,
        min_idle_ms: int,
        start_id: str,
        count: int = 1,
    ) -> tuple[Any, list[tuple[str, dict[str, str]]], Any]:
        pending = list(self.pending[f"{stream}:{group}"].items())[:count]
        reclaimed = [(entry_id, fields) for entry_id, fields in pending]
        for entry_id, _fields in reclaimed:
            self.delivery_counts[entry_id] = self.delivery_counts.get(entry_id, 0) + 1
        return ("0-0", reclaimed, [])

    async def xpending_range(
        self,
        stream: str,
        group: str,
        min: str,
        max: str,
        count: int,
    ) -> list[dict[str, Any]]:
        if min not in self.pending[f"{stream}:{group}"]:
            return []
        return [
            {
                "message_id": min,
                "consumer": "fake",
                "time_since_delivered": 0,
                "times_delivered": self.delivery_counts.get(min, 1),
            }
        ][:count]

    async def aclose(self) -> None:
        return None

    def dump_stream(self, stream: str) -> list[dict[str, Any]]:
        return [json.loads(fields["payload"]) for _, fields in self.streams.get(stream, []) if "payload" in fields]
