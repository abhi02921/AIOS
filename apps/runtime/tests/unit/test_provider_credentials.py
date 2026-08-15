import pytest

from aios_runtime.config import Settings, reset_settings
from aios_runtime.errors import ProviderError
from aios_runtime.router.model_router import InvokeRequest, ModelRouter
from aios_runtime.router.providers.fake_model import ModelMessage


@pytest.mark.asyncio
async def test_openai_requires_api_key(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.delenv("OPENAI_API_KEY", raising=False)
    reset_settings()
    router = ModelRouter(Settings())
    with pytest.raises(ProviderError, match="OPENAI_API_KEY"):
        await router.invoke(
            InvokeRequest(
                provider="openai",
                model="gpt-4o-mini",
                messages=[ModelMessage(role="user", content="hello")],
            )
        )


@pytest.mark.asyncio
async def test_anthropic_requires_api_key(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.delenv("ANTHROPIC_API_KEY", raising=False)
    reset_settings()
    router = ModelRouter(Settings())
    with pytest.raises(ProviderError, match="ANTHROPIC_API_KEY"):
        await router.invoke(
            InvokeRequest(
                provider="anthropic",
                model="claude-3-5-sonnet-20241022",
                messages=[ModelMessage(role="user", content="hello")],
            )
        )
