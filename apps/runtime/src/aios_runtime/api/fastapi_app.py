"""FastAPI health and debug endpoints."""

from __future__ import annotations

from typing import Any

from fastapi import FastAPI, HTTPException
from psycopg import AsyncConnection
from redis.asyncio import Redis

from aios_runtime.config import Settings, get_settings


def create_app(settings: Settings | None = None) -> FastAPI:
    cfg = settings or get_settings()
    app = FastAPI(title="AIOS Runtime", version="0.1.0")
    app.state.settings = cfg
    app.state.engine = None
    app.state.worker = None

    @app.get("/health")
    async def health() -> dict[str, str]:
        return {"status": "ok"}

    @app.get("/readiness")
    async def readiness() -> dict[str, Any]:
        checks: dict[str, Any] = {"redis": False, "postgres": False}
        try:
            redis = Redis.from_url(cfg.redis_url, decode_responses=True)
            checks["redis"] = bool(await redis.ping())
            await redis.aclose()
        except Exception as exc:  # noqa: BLE001
            checks["redisError"] = type(exc).__name__
        if cfg.database_url == "memory://":
            checks["postgres"] = True
        else:
            try:
                connection = await AsyncConnection.connect(
                    cfg.database_url,
                    connect_timeout=3,
                )
                try:
                    await connection.execute("SELECT 1")
                    checks["postgres"] = True
                finally:
                    await connection.close()
            except Exception as exc:  # noqa: BLE001
                checks["postgresError"] = type(exc).__name__
        worker = app.state.worker
        if worker is not None:
            checks["worker"] = worker.health_details()
        ready = bool(
            checks["redis"]
            and checks["postgres"]
            and (worker is None or checks["worker"]["healthy"])
        )
        if not ready:
            raise HTTPException(status_code=503, detail=checks)
        return {"status": "ready", "checks": checks}

    if cfg.expose_debug_state:

        @app.get("/runs/{run_id}/state")
        async def run_state(run_id: str) -> dict[str, Any]:
            engine = app.state.engine
            if engine is None:
                raise HTTPException(
                    status_code=503,
                    detail="Engine not attached.",
                )
            state = await engine.get_state(run_id)
            if state is None:
                raise HTTPException(
                    status_code=404,
                    detail="Run state not found.",
                )
            return state.model_dump()

    return app
