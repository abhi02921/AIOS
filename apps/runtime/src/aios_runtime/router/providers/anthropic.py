"""Anthropic messages adapter."""

from __future__ import annotations

import time
from typing import Any

from anthropic import AsyncAnthropic

from aios_runtime.errors import ProviderError
from aios_runtime.router.providers.fake_model import (
    ModelMessage,
    ModelResult,
    ModelToolCall,
    ModelToolDefinition,
    ModelUsage,
)


class AnthropicProvider:
    def __init__(self, api_key: str) -> None:
        self._client = AsyncAnthropic(api_key=api_key)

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
        system = next((message.content for message in messages if message.role == "system"), None)
        user_messages = [
            {"role": message.role, "content": message.content} for message in messages if message.role != "system"
        ]
        request: dict[str, Any] = {
            "model": model,
            "system": system or "",
            "messages": user_messages,
            "temperature": temperature,
            "max_tokens": max_tokens or 1024,
            "timeout": timeout or 60,
        }
        if tools:
            request["tools"] = [
                {
                    "name": tool.name,
                    "description": tool.description,
                    "input_schema": tool.parameters,
                }
                for tool in tools
            ]
        try:
            response = await self._client.messages.create(**request)
        except Exception as exc:  # noqa: BLE001
            raise ProviderError(str(exc), retryable=True) from exc

        tool_calls: list[ModelToolCall] = []
        text_parts: list[str] = []
        for block in response.content:
            if block.type == "text":
                text_parts.append(block.text)
            elif block.type == "tool_use":
                tool_calls.append(
                    ModelToolCall(id=block.id, name=block.name, arguments=dict(block.input)),
                )
        usage = response.usage
        prompt_tokens = usage.input_tokens
        completion_tokens = usage.output_tokens
        cost = prompt_tokens * 0.000003 + completion_tokens * 0.000015
        return ModelResult(
            content="".join(text_parts) or None,
            tool_calls=tool_calls,
            usage=ModelUsage(prompt_tokens=prompt_tokens, completion_tokens=completion_tokens, cost_usd=cost),
            latency_ms=int((time.perf_counter() - started) * 1000),
        )
