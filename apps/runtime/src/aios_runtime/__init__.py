"""Runtime entrypoint."""

from __future__ import annotations

import asyncio
import sys

import uvicorn

from aios_runtime.api.fastapi_app import create_app
from aios_runtime.config import get_settings
from aios_runtime.worker import RuntimeWorker


def main() -> None:
    settings = get_settings()
    if len(sys.argv) > 1 and sys.argv[1] == "api":
        uvicorn.run(create_app(settings), host=settings.api_host, port=settings.api_port)
        return

    async def _run() -> None:
        api = create_app(settings)
        worker = RuntimeWorker(settings)
        engine = await worker.start()
        api.state.engine = engine
        api.state.worker = worker
        config = uvicorn.Config(api, host=settings.api_host, port=settings.api_port, log_level="info")
        server = uvicorn.Server(config)
        try:
            await server.serve()
        finally:
            await worker.stop()

    asyncio.run(_run())
