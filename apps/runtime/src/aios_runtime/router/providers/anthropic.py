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
from aios_runtime.router.sampling import sampling_temperature


def build_anthropic_request(
    *,
    model: str,
    messages: list[ModelMessage],
    tools: list[ModelToolDefinition] | None,
    temperature: float | None,
    max_tokens: int | None,
    timeout: float | None,
    supports_temperature: bool | None = None,
    supports_max_tokens: bool | None = None,
) -> dict[str, Any]:
    system = next((message.content for message in messages if message.role == "system"), None)
    user_messages = [
        {"role": message.role, "content": message.content} for message in messages if message.role != "system"
    ]
    request: dict[str, Any] = {
        "model": model,
        "system": system or "",
        "messages": user_messages,
        "max_tokens": max_tokens or 1024,
        "timeout": timeout or 60,
    }
    sampled_temperature = sampling_temperature(model, temperature, supports_temperature)
    if sampled_temperature is not None:
        request["temperature"] = sampled_temperature
    if tools:
        request["tools"] = [
            {
                "name": tool.name,
                "description": tool.description,
                "input_schema": tool.parameters,
            }
            for tool in tools
        ]
    return request


class AnthropicProvider:
    def __init__(self, api_key: str) -> None:
        self._client = AsyncAnthropic(api_key=api_key)

    async def invoke(
        self,
        *,
        model: str,
        messages: list[ModelMessage],
        tools: list[ModelToolDefinition] | None = None,
        temperature: float | None = None,
        max_tokens: int | None = None,
        timeout: float | None = None,
        supports_temperature: bool | None = None,
        supports_max_tokens: bool | None = None,
    ) -> ModelResult:
        started = time.perf_counter()
        request = build_anthropic_request(
            model=model,
            messages=messages,
            tools=tools,
            temperature=temperature,
            max_tokens=max_tokens,
            timeout=timeout,
            supports_temperature=supports_temperature,
            supports_max_tokens=supports_max_tokens,
        )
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
