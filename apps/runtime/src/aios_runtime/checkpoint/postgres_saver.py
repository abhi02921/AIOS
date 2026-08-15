"""Checkpoint store wiring."""

from __future__ import annotations

from typing import Any
from urllib.parse import parse_qsl, urlencode, urlsplit, urlunsplit

from langgraph.checkpoint.memory import MemorySaver
from psycopg import AsyncConnection

from aios_runtime.config import Settings

_active_managers: list[Any] = []


async def create_checkpointer(settings: Settings) -> Any:
    if settings.database_url in {"memory://", "sqlite://"}:
        return MemorySaver()

    from langgraph.checkpoint.postgres.aio import AsyncPostgresSaver

    connection = await AsyncConnection.connect(
        settings.database_url,
        autocommit=True,
    )
    try:
        await connection.execute("CREATE SCHEMA IF NOT EXISTS langgraph")
    finally:
        await connection.close()

    manager = AsyncPostgresSaver.from_conn_string(
        _with_checkpoint_search_path(settings.database_url),
    )
    saver = await manager.__aenter__()
    await saver.setup()
    _active_managers.append(manager)
    return saver


async def close_checkpointers() -> None:
    while _active_managers:
        manager = _active_managers.pop()
        await manager.__aexit__(None, None, None)


def _with_checkpoint_search_path(database_url: str) -> str:
    parts = urlsplit(database_url)
    query = dict(parse_qsl(parts.query, keep_blank_values=True))
    query["options"] = "-csearch_path=langgraph"
    return urlunsplit(
        (
            parts.scheme,
            parts.netloc,
            parts.path,
            urlencode(query),
            parts.fragment,
        )
    )
