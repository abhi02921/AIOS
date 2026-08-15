"""Runtime event emitter with monotonic sequencing."""

from __future__ import annotations

import hashlib
import json
from datetime import UTC, datetime
from typing import Any, Literal, cast

from redis.asyncio import Redis

from aios_runtime.config import Settings
from aios_runtime.models.contracts import RunEventEnvelope
from aios_runtime.telemetry.redaction import redact_copy
from aios_runtime.uuid7 import new_uuid_v7

_EMIT_SCRIPT = """
-- aios:event:emit
local dedup_enabled = ARGV[1] == "1"
if dedup_enabled then
  local existing = redis.call("GET", KEYS[3])
  if existing then
    return existing
  end
end
local sequence = redis.call("INCR", KEYS[1])
local event = cjson.decode(ARGV[2])
event["sequence"] = sequence
local encoded = cjson.encode(event)
redis.call("XADD", KEYS[2], "*", "payload", encoded)
if dedup_enabled then
  redis.call("SET", KEYS[3], encoded, "EX", ARGV[3])
end
return encoded
"""


class EventEmitter:
    def __init__(self, redis: Redis, settings: Settings, worker_id: str) -> None:
        self._redis = redis
        self._settings = settings
        self._worker_id = worker_id

    async def emit(
        self,
        *,
        run_id: str,
        trace_id: str,
        event_type: str,
        data: dict,
        dedup_key: str | None = None,
    ) -> RunEventEnvelope:
        envelope_payload: dict[str, Any] = {
            "schemaVersion": "1.0",
            "eventId": new_uuid_v7(),
            "runId": run_id,
            "sequence": 0,
            "type": cast(
                Literal[
                    "run.status_changed",
                    "step.started",
                    "step.progress",
                    "step.finished",
                    "approval.requested",
                    "run.finished",
                ],
                event_type,
            ),
            "occurredAt": datetime.now(UTC).isoformat(),
            "traceId": trace_id,
            "workerId": self._worker_id,
            "data": redact_copy(data),
        }
        dedup_hash = hashlib.sha256((dedup_key or envelope_payload["eventId"]).encode()).hexdigest()
        encoded = await self._redis.eval(
            _EMIT_SCRIPT,
            3,
            f"{self._settings.redis_seq_prefix}{run_id}",
            self._settings.redis_stream_events,
            f"aios:run:event-dedup:{dedup_hash}",
            "1" if dedup_key else "0",
            json.dumps(envelope_payload, separators=(",", ":")),
            str(self._settings.event_dedup_ttl_seconds),
        )
        if isinstance(encoded, bytes):
            encoded = encoded.decode()
        return RunEventEnvelope.model_validate_json(str(encoded))
