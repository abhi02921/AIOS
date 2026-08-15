"""Deterministic fake model provider (test-only)."""

from __future__ import annotations

import json
import time
from dataclasses import dataclass
from typing import Any


@dataclass(frozen=True)
class ModelMessage:
    role: str
    content: str


@dataclass(frozen=True)
class ModelToolDefinition:
    name: str
    description: str
    parameters: dict[str, Any]


@dataclass(frozen=True)
class ModelToolCall:
    id: str
    name: str
    arguments: dict[str, Any]


@dataclass(frozen=True)
class ModelUsage:
    prompt_tokens: int
    completion_tokens: int
    cost_usd: float = 0.0


@dataclass(frozen=True)
class ModelResult:
    content: str | None
    tool_calls: list[ModelToolCall]
    usage: ModelUsage
    latency_ms: int


class FakeModelProvider:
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
        last_user = next((message.content for message in reversed(messages) if message.role == "user"), "")
        if tools and "tool:" in last_user.lower():
            tool_name = tools[0].name
            result = ModelResult(
                content=None,
                tool_calls=[
                    ModelToolCall(
                        id="fake-call-1",
                        name=tool_name,
                        arguments={"input": last_user},
                    )
                ],
                usage=ModelUsage(prompt_tokens=10, completion_tokens=0),
                latency_ms=int((time.perf_counter() - started) * 1000),
            )
            return result
        payload = {"model": model, "response": f"fake:{last_user or 'empty'}", "temperature": temperature}
        return ModelResult(
            content=json.dumps(payload),
            tool_calls=[],
            usage=ModelUsage(prompt_tokens=12, completion_tokens=18),
            latency_ms=int((time.perf_counter() - started) * 1000),
        )
