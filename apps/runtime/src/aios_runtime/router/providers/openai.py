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
from aios_runtime.router.sampling import model_supports_max_tokens, sampling_max_tokens, sampling_temperature


def build_openai_request(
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
    request: dict[str, Any] = {
        "model": model,
        "messages": [{"role": message.role, "content": message.content} for message in messages],
        "timeout": timeout or 60,
    }
    sampled_temperature = sampling_temperature(model, temperature, supports_temperature)
    sampled_max_tokens = sampling_max_tokens(model, max_tokens, supports_max_tokens)
    if sampled_temperature is not None:
        request["temperature"] = sampled_temperature
    if sampled_max_tokens is not None:
        request["max_tokens"] = sampled_max_tokens
    elif max_tokens is not None and not model_supports_max_tokens(model, supports_max_tokens):
        request["max_completion_tokens"] = max_tokens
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
    return request


class OpenAIProvider:
    def __init__(self, api_key: str) -> None:
        self._client = AsyncOpenAI(api_key=api_key)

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
        request = build_openai_request(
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
