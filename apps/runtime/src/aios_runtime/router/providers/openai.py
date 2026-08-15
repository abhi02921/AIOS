"""OpenAI chat completions adapter."""

from __future__ import annotations

import json
import time
from typing import Any

from openai import AsyncOpenAI

from aios_runtime.errors import ProviderError
from aios_runtime.router.providers.fake_model import (
    ModelMessage,
    ModelResult,
    ModelToolCall,
    ModelToolDefinition,
    ModelUsage,
)


class OpenAIProvider:
    def __init__(self, api_key: str) -> None:
        self._client = AsyncOpenAI(api_key=api_key)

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
        request: dict[str, Any] = {
            "model": model,
            "messages": [{"role": message.role, "content": message.content} for message in messages],
            "temperature": temperature,
            "max_tokens": max_tokens,
            "timeout": timeout or 60,
        }
        if tools:
            request["tools"] = [
                {
                    "type": "function",
                    "function": {
                        "name": tool.name,
                        "description": tool.description,
                        "parameters": tool.parameters,
                    },
                }
                for tool in tools
            ]
        try:
            response = await self._client.chat.completions.create(**request)
        except Exception as exc:  # noqa: BLE001
            raise ProviderError(str(exc), retryable=True) from exc

        choice = response.choices[0].message
        tool_calls: list[ModelToolCall] = []
        for call in choice.tool_calls or []:
            function = getattr(call, "function", None)
            if function is None:
                continue
            tool_calls.append(
                ModelToolCall(
                    id=call.id,
                    name=function.name,
                    arguments=json.loads(function.arguments or "{}"),
                )
            )
        usage = response.usage
        prompt_tokens = usage.prompt_tokens if usage else 0
        completion_tokens = usage.completion_tokens if usage else 0
        cost = prompt_tokens * 0.000002 + completion_tokens * 0.000006
        return ModelResult(
            content=choice.content,
            tool_calls=tool_calls,
            usage=ModelUsage(prompt_tokens=prompt_tokens, completion_tokens=completion_tokens, cost_usd=cost),
            latency_ms=int((time.perf_counter() - started) * 1000),
        )
