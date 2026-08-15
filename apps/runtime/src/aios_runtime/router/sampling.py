"""Model sampling parameter support.

Reasoning-family OpenAI IDs reject temperature / max_tokens. Chat-tuned
exceptions (gpt-5-chat*) still accept sampling.

Keep in sync with packages/shared/src/model-sampling.ts
"""

from __future__ import annotations


def model_supports_temperature(model: str, supported: bool | None = None) -> bool:
    if supported is not None:
        return supported
    lowered = model.lower()
    if lowered.startswith("gpt-5-chat"):
        return True
    return not lowered.startswith(("gpt-5", "o1", "o3", "o4"))


def model_supports_max_tokens(model: str, supported: bool | None = None) -> bool:
    if supported is not None:
        return supported
    lowered = model.lower()
    if lowered.startswith("gpt-5-chat"):
        return True
    return not lowered.startswith("gpt-5")


def sampling_temperature(
    model: str,
    temperature: float | None,
    supported: bool | None = None,
) -> float | None:
    if temperature is None or not model_supports_temperature(model, supported):
        return None
    return temperature


def sampling_max_tokens(
    model: str,
    max_tokens: int | None,
    supported: bool | None = None,
) -> int | None:
    if max_tokens is None or not model_supports_max_tokens(model, supported):
        return None
    return max_tokens
