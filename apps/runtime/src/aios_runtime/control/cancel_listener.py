"""Cancel pub/sub listener."""

from __future__ import annotations

import asyncio
import json

from redis.asyncio import Redis

from aios_runtime.config import Settings
from aios_runtime.executors.context import ExecutionContext
from aios_runtime.logging import get_logger

logger = get_logger(__name__)


async def run_cancel_listener(redis: Redis, settings: Settings, ctx: ExecutionContext) -> None:
    pubsub = redis.pubsub()
    await pubsub.subscribe(settings.redis_channel_control)
    try:
        async for message in pubsub.listen():
            if message["type"] != "message":
                continue
            raw = message["data"]
            if isinstance(raw, bytes):
                raw = raw.decode()
            payload = json.loads(raw)
            if payload.get("signal") == "cancel" and payload.get("runId"):
                run_id = payload["runId"]
                ctx.mark_canceled(run_id)
                logger.info("cancel_signal_received", run_id=run_id)
    except asyncio.CancelledError:
        await pubsub.unsubscribe(settings.redis_channel_control)
        raise
