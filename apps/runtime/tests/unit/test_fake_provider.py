from unittest.mock import AsyncMock

import pytest

from aios_runtime.config import Settings
from aios_runtime.errors import ProviderError
from aios_runtime.router.model_router import InvokeRequest, ModelRouter
from aios_runtime.router.providers.fake_model import ModelMessage


@pytest.mark.asyncio
async def test_fake_provider_requires_flag(settings: Settings, monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("AIOS_ENABLE_FAKE_MODEL", "false")
    from aios_runtime.config import reset_settings

    reset_settings()
    router = ModelRouter(Settings())
    with pytest.raises(ProviderError):
        await router.invoke(
            InvokeRequest(
                provider="fake",
                model="fake-1",
                messages=[ModelMessage(role="user", content="hello")],
            )
        )


@pytest.mark.asyncio
async def test_fake_provider_deterministic(settings: Settings) -> None:
    router = ModelRouter(settings)
    result = await router.invoke(
        InvokeRequest(
            provider="fake",
            model="fake-1",
            messages=[ModelMessage(role="user", content="hello")],
        )
    )
    assert result.content is not None
    assert "fake:hello" in result.content


@pytest.mark.asyncio
async def test_fake_provider_retries_retryable_failures(
    settings: Settings,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    router = ModelRouter(settings)
    request = InvokeRequest(
        provider="fake",
        model="fake-1",
        messages=[ModelMessage(role="user", content="retry")],
        retry_max=1,
        retry_backoff_ms=0,
    )
    expected = await router._fake.invoke(
        model=request.model,
        messages=request.messages,
        tools=request.tools,
        temperature=request.temperature,
        max_tokens=request.max_tokens,
        timeout=request.timeout,
    )
    invoke = AsyncMock(
        side_effect=[
            ProviderError("temporary failure", retryable=True),
            expected,
        ]
    )
    monkeypatch.setattr(router._fake, "invoke", invoke)

    result = await router.invoke(request)

    assert result == expected
    assert invoke.await_count == 2
