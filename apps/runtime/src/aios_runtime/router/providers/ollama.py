"""Ollama local model adapter."""

from __future__ import annotations

import time

import httpx

from aios_runtime.errors import ProviderError
from aios_runtime.router.providers.fake_model import (
    ModelMessage,
    ModelResult,
    ModelToolDefinition,
    ModelUsage,
)


class OllamaProvider:
    def __init__(self, base_url: str) -> None:
        self._base_url = base_url.rstrip("/")

    async def invoke(
        self,
        *,
        model: str,
        messages: list[ModelMessage],
        tools: list[ModelToolDefinition] | None = None,
        temperature: float = 0.2,
        max_tokens: int | None = None,
        timeout: float | None = None,
    ) -> ModelResult:
        started = time.perf_counter()
        payload = {
            "model": model,
            "messages": [{"role": message.role, "content": message.content} for message in messages],
            "stream": False,
            "options": {"temperature": temperature},
        }
        try:
            async with httpx.AsyncClient(timeout=timeout or 60) as client:
                response = await client.post(f"{self._base_url}/api/chat", json=payload)
                response.raise_for_status()
                body = response.json()
        except Exception as exc:  # noqa: BLE001
            raise ProviderError(str(exc), retryable=True) from exc

        content = body.get("message", {}).get("content")
        prompt_tokens = body.get("prompt_eval_count", 0)
        completion_tokens = body.get("eval_count", 0)
        return ModelResult(
            content=content,
            tool_calls=[],
            usage=ModelUsage(prompt_tokens=int(prompt_tokens), completion_tokens=int(completion_tokens), cost_usd=0.0),
            latency_ms=int((time.perf_counter() - started) * 1000),
        )
