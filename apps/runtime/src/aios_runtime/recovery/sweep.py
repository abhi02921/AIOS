"""XAUTOCLAIM recovery sweep."""

from __future__ import annotations

from collections.abc import Awaitable, Callable
from typing import Any

from redis.asyncio import Redis

from aios_runtime.config import Settings
from aios_runtime.logging import get_logger

logger = get_logger(__name__)


async def recovery_sweep(
    redis: Redis,
    settings: Settings,
    dispatch: Callable[[str, dict[str, Any]], Awaitable[None]],
) -> None:
    try:
        result = await redis.xautoclaim(
            settings.redis_stream_jobs,
            settings.redis_jobs_group,
            settings.worker_consumer_name,
            settings.autoclaim_min_idle_ms,
            "0-0",
            count=settings.job_batch_size,
        )
    except Exception as exc:  # noqa: BLE001
        logger.warning("autoclaim_failed", error=str(exc))
        return

    messages: list[tuple[str, dict[str, str]]] = []
    if isinstance(result, tuple) and len(result) > 1 and isinstance(result[1], list):
        messages = result[1]
    for entry_id, fields in messages:
        payload_raw = fields.get("payload")
        if not payload_raw:
            continue
        logger.info("reclaimed_job", entry_id=entry_id)
        await dispatch(entry_id, fields)
