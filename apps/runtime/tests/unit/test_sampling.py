from aios_runtime.router.providers.anthropic import build_anthropic_request
from aios_runtime.router.providers.fake_model import ModelMessage
from aios_runtime.router.providers.openai import build_openai_request
from aios_runtime.router.sampling import model_supports_temperature, sampling_temperature


def test_gpt5_family_omits_temperature() -> None:
    assert model_supports_temperature("gpt-5") is False
    assert sampling_temperature("gpt-5", 0.7) is None
    request = build_openai_request(
        model="gpt-5",
        messages=[ModelMessage(role="user", content="hi")],
        tools=None,
        temperature=0.7,
        max_tokens=1024,
        timeout=30,
    )
    assert "temperature" not in request
    assert "max_tokens" not in request
    assert request["max_completion_tokens"] == 1024


def test_snapshot_flag_overrides_name_heuristic() -> None:
    request = build_openai_request(
        model="custom-reasoner",
        messages=[ModelMessage(role="user", content="hi")],
        tools=None,
        temperature=0.7,
        max_tokens=128,
        timeout=30,
        supports_temperature=False,
        supports_max_tokens=False,
    )
    assert "temperature" not in request
    assert "max_tokens" not in request
    assert request["max_completion_tokens"] == 128


def test_gpt41_keeps_sampling() -> None:
    request = build_openai_request(
        model="gpt-4.1",
        messages=[ModelMessage(role="user", content="hi")],
        tools=None,
        temperature=0.2,
        max_tokens=256,
        timeout=30,
    )
    assert request["temperature"] == 0.2
    assert request["max_tokens"] == 256


def test_anthropic_omits_temperature_when_unsupported() -> None:
    request = build_anthropic_request(
        model="gpt-5",
        messages=[ModelMessage(role="user", content="hi")],
        tools=None,
        temperature=0.4,
        max_tokens=None,
        timeout=30,
        supports_temperature=False,
    )
    assert "temperature" not in request
    assert request["max_tokens"] == 1024
