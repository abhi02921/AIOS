"""Provider-agnostic model router."""

from __future__ import annotations

import asyncio
import random
from dataclasses import dataclass

from tenacity import AsyncRetrying, retry_if_exception, stop_after_attempt, wait_exponential_jitter

from aios_runtime.config import Settings
from aios_runtime.errors import ProviderError
from aios_runtime.router.circuit_breaker import CircuitBreaker
from aios_runtime.router.providers.anthropic import AnthropicProvider
from aios_runtime.router.providers.fake_model import (
    FakeModelProvider,
    ModelMessage,
    ModelResult,
    ModelToolDefinition,
)
from aios_runtime.router.providers.ollama import OllamaProvider
from aios_runtime.router.providers.openai import OpenAIProvider
from aios_runtime.telemetry.tracer import span


@dataclass(frozen=True)
class InvokeRequest:
    provider: str
    model: str
    messages: list[ModelMessage]
    tools: list[ModelToolDefinition] | None = None
    temperature: float | None = None
    max_tokens: int | None = None
    timeout: float | None = None
    retry_max: int = 2
    retry_backoff_ms: int = 500
    supports_temperature: bool | None = None
    supports_max_tokens: bool | None = None


class ModelRouter:
    def __init__(self, settings: Settings) -> None:
        self._settings = settings
        self._breaker = CircuitBreaker()
        self._fake = FakeModelProvider()
        self._openai = OpenAIProvider(settings.openai_api_key) if settings.openai_api_key else None
        self._anthropic = AnthropicProvider(settings.anthropic_api_key) if settings.anthropic_api_key else None
        self._ollama = OllamaProvider(settings.ollama_base_url)

    async def invoke(self, request: InvokeRequest) -> ModelResult:
        with span(
            "gen_ai.chat",
            attributes={
                "gen_ai.system": request.provider,
                "gen_ai.request.model": request.model,
                **(
                    {"gen_ai.request.temperature": request.temperature}
                    if request.temperature is not None
                    else {}
                ),
                "gen_ai.operation.name": "chat",
            },
        ) as current_span:
            result = await self._invoke(request)
            current_span.set_attribute(
                "gen_ai.usage.input_tokens",
                result.usage.prompt_tokens,
            )
            current_span.set_attribute(
                "gen_ai.usage.output_tokens",
                result.usage.completion_tokens,
            )
            return result

    async def _invoke(self, request: InvokeRequest) -> ModelResult:
        is_fake = request.provider == "fake"
        if is_fake:
            if not self._settings.aios_enable_fake_model:
                raise ProviderError("Fake model provider is disabled.", retryable=False)
            provider = self._fake
        else:
            provider = self._resolve_provider(request.provider)

        if not is_fake and not self._breaker.allow(request.provider):
            raise ProviderError(f"Circuit open for provider {request.provider}.", retryable=True)

        retrying = AsyncRetrying(
            stop=stop_after_attempt(max(1, request.retry_max + 1)),
            wait=wait_exponential_jitter(initial=request.retry_backoff_ms / 1000, max=8),
            retry=retry_if_exception(lambda exc: isinstance(exc, ProviderError) and exc.retryable),
            reraise=True,
        )
        try:
            async for attempt in retrying:
                with attempt:
                    result = await provider.invoke(
                        model=request.model,
                        messages=request.messages,
                        tools=request.tools,
                        temperature=request.temperature,
                        max_tokens=request.max_tokens,
                        timeout=request.timeout,
                        supports_temperature=request.supports_temperature,
                        supports_max_tokens=request.supports_max_tokens,
                    )
            if not is_fake:
                self._breaker.record_success(request.provider)
            return result
        except ProviderError as exc:
            if not is_fake:
                self._breaker.record_failure(request.provider)
            raise exc
        except Exception as exc:  # noqa: BLE001
            if not is_fake:
                self._breaker.record_failure(request.provider)
            raise ProviderError(str(exc), retryable=False) from exc

    def _resolve_provider(self, provider: str):
        if provider == "openai":
            if self._openai is None:
                raise ProviderError("OPENAI_API_KEY is not configured.", retryable=False)
            return self._openai
        if provider == "anthropic":
            if self._anthropic is None:
                raise ProviderError("ANTHROPIC_API_KEY is not configured.", retryable=False)
            return self._anthropic
        if provider == "ollama":
            return self._ollama
        raise ProviderError(f"Unsupported provider: {provider}", retryable=False)


async def jitter_sleep(base_ms: int) -> None:
    await asyncio.sleep((base_ms + random.randint(0, base_ms)) / 1000)
