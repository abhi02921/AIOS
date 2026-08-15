"""Per-run Redis lease with token ownership."""

from __future__ import annotations

import json
import secrets
from dataclasses import dataclass
from datetime import UTC, datetime

from redis.asyncio import Redis

from aios_runtime.config import Settings


@dataclass(frozen=True)
class LeaseHandle:
    run_id: str
    worker_id: str
    token: str
    value: str = ""


_RENEW_SCRIPT = """
-- aios:lease:renew
if redis.call("GET", KEYS[1]) ~= ARGV[1] then
  return 0
end
return redis.call("PEXPIRE", KEYS[1], ARGV[2])
"""

_RELEASE_SCRIPT = """
-- aios:lease:release
if redis.call("GET", KEYS[1]) ~= ARGV[1] then
  return 0
end
return redis.call("DEL", KEYS[1])
"""


class RunLeaseManager:
    def __init__(self, redis: Redis, settings: Settings) -> None:
        self._redis = redis
        self._settings = settings

    def _key(self, run_id: str) -> str:
        return f"{self._settings.redis_lease_prefix}{run_id}"

    async def acquire(self, run_id: str, worker_id: str) -> LeaseHandle | None:
        token = secrets.token_urlsafe(16)
        payload = json.dumps(
            {
                "workerId": worker_id,
                "token": token,
                "startedAt": datetime.now(UTC).isoformat(),
            }
        )
        acquired = await self._redis.set(
            self._key(run_id),
            payload,
            nx=True,
            px=self._settings.lease_ttl_ms,
        )
        if not acquired:
            return None
        return LeaseHandle(
            run_id=run_id,
            worker_id=worker_id,
            token=token,
            value=payload,
        )

    async def renew(self, handle: LeaseHandle) -> bool:
        renewed = await self._redis.eval(
            _RENEW_SCRIPT,
            1,
            self._key(handle.run_id),
            handle.value,
            str(self._settings.lease_ttl_ms),
        )
        return bool(renewed)

    async def release(self, handle: LeaseHandle) -> None:
        await self._redis.eval(
            _RELEASE_SCRIPT,
            1,
            self._key(handle.run_id),
            handle.value,
        )

    async def is_held_by_other(self, run_id: str, worker_id: str) -> bool:
        current = await self._redis.get(self._key(run_id))
        if current is None:
            return False
        payload = json.loads(current)
        return payload.get("workerId") != worker_id
