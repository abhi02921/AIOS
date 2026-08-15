"""ReAct-style agent harness."""

from __future__ import annotations

import json
from collections.abc import Awaitable, Callable
from dataclasses import dataclass
from typing import Any

from aios_runtime.errors import TerminalError, ToolError
from aios_runtime.harness.memory import RunScopedMemory
from aios_runtime.models.contracts import AgentVersionSnapshot, RunState, SessionMessage, TokenUsage
from aios_runtime.router.model_router import InvokeRequest, ModelRouter
from aios_runtime.router.providers.fake_model import ModelMessage, ModelToolDefinition
from aios_runtime.tools.registry import ToolRegistry


@dataclass(frozen=True)
class AgentResult:
    output: dict[str, Any]
    tokens: TokenUsage
    cost_usd: float


class AgentHarness:
    def __init__(
        self,
        *,
        snapshot: AgentVersionSnapshot,
        router: ModelRouter,
        tools: ToolRegistry,
        tool_invoker: Callable[[str, dict[str, Any]], Awaitable[dict[str, Any]]] | None = None,
        max_turns: int = 8,
    ) -> None:
        self._snapshot = snapshot
        self._router = router
        self._tools = tools
        self._tool_invoker = tool_invoker
        self._max_turns = max_turns

    async def run(self, *, state: RunState, memory_key: str, user_input: dict[str, Any]) -> AgentResult:
        memory = RunScopedMemory(state, memory_key) if self._snapshot.memoryType == "session" else None
        messages: list[ModelMessage] = [ModelMessage(role="system", content=self._snapshot.systemPrompt)]
        if memory:
            for item in memory.get_messages():
                role = "user" if item.role == "tool" else item.role
                messages.append(ModelMessage(role=role, content=item.content))
        messages.append(ModelMessage(role="user", content=json.dumps(user_input)))

        tool_defs = [
            ModelToolDefinition(name=tool.key, description=f"Tool {tool.key}", parameters={"type": "object"})
            for tool in self._snapshot.tools
        ]
        total_prompt = 0
        total_completion = 0
        total_cost = 0.0
        final_content = ""

        completed = False
        for _ in range(self._max_turns):
            result = await self._router.invoke(
                InvokeRequest(
                    provider=self._snapshot.modelProvider,
                    model=self._snapshot.modelId,
                    messages=messages,
                    tools=tool_defs or None,
                    temperature=self._snapshot.temperature,
                    max_tokens=self._snapshot.maxTokens,
                    timeout=self._snapshot.timeoutSeconds,
                    retry_max=self._snapshot.retryMax,
                    retry_backoff_ms=self._snapshot.retryBackoffMs,
                    supports_temperature=self._snapshot.supportsTemperature,
                    supports_max_tokens=self._snapshot.supportsMaxTokens,
                )
            )
            total_prompt += result.usage.prompt_tokens
            total_completion += result.usage.completion_tokens
            total_cost += result.usage.cost_usd

            if result.tool_calls:
                for call in result.tool_calls:
                    tool_output = await self._invoke_tool(call.name, call.arguments)
                    tool_message = json.dumps(tool_output)
                    messages.append(
                        ModelMessage(
                            role="assistant",
                            content=f"Requested tool {call.name}.",
                        )
                    )
                    messages.append(
                        ModelMessage(
                            role="user",
                            content=f"Tool {call.name} result: {tool_message}",
                        )
                    )
                    if memory:
                        memory.append(SessionMessage(role="assistant", content=f"tool:{call.name}"))
                        memory.append(SessionMessage(role="tool", content=tool_message))
                continue

            final_content = result.content or ""
            if memory:
                memory.append(SessionMessage(role="assistant", content=final_content))
            completed = True
            break

        if not completed:
            raise TerminalError(f"Agent exceeded the ReAct turn limit ({self._max_turns}).")

        output = {"content": final_content, "role": self._snapshot.role, "goal": self._snapshot.goal}
        return AgentResult(
            output=output,
            tokens=TokenUsage(prompt=total_prompt, completion=total_completion, total=total_prompt + total_completion),
            cost_usd=total_cost,
        )

    async def _invoke_tool(self, name: str, arguments: dict[str, Any]) -> dict[str, Any]:
        if self._tool_invoker is not None:
            return await self._tool_invoker(name, arguments)
        for tool in self._snapshot.tools:
            if tool.key == name:
                return await self._tools.invoke(tool, arguments)
        raise ToolError(f"Tool {name} is not bound to this agent.")
