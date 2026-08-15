"""Dependency-free UUIDv7 generation for durable contract identifiers."""

from __future__ import annotations

import secrets
import time
from uuid import UUID


def new_uuid_v7() -> str:
    timestamp_ms = int(time.time_ns() // 1_000_000)
    value = bytearray(timestamp_ms.to_bytes(6, "big") + secrets.token_bytes(10))
    value[6] = (value[6] & 0x0F) | 0x70
    value[8] = (value[8] & 0x3F) | 0x80
    return str(UUID(bytes=bytes(value)))
