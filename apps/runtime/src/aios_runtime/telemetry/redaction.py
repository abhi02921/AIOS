"""Safe redaction for logs, spans, and events."""

from __future__ import annotations

import copy
import re
from typing import Any

REDACT_KEYS = frozenset(
    {
        "authorization",
        "api_key",
        "apikey",
        "password",
        "secret",
        "token",
        "cookie",
        "x-api-key",
        "openai_api_key",
        "anthropic_api_key",
    }
)
MAX_CONTENT_LEN = 4096
SENSITIVE_KEY_FRAGMENTS = (
    "secret",
    "password",
    "api_key",
    "authorization",
    "cookie",
)


def _redact_value(key: str, value: Any) -> Any:
    normalized = re.sub(r"(?<!^)(?=[A-Z])", "_", key).lower().replace("-", "_")
    is_secret_token = normalized == "token" or normalized.endswith("_token")
    if normalized in REDACT_KEYS or is_secret_token or any(
        fragment in normalized for fragment in SENSITIVE_KEY_FRAGMENTS
    ):
        return "[REDACTED]"
    if isinstance(value, str) and len(value) > MAX_CONTENT_LEN:
        return value[:MAX_CONTENT_LEN] + "[REDACTED]"
    return value


def redact_data(value: Any) -> Any:
    if isinstance(value, dict):
        return {key: _redact_value(key, redact_data(item)) for key, item in value.items()}
    if isinstance(value, list):
        return [redact_data(item) for item in value]
    return value


def redact_copy(value: Any) -> Any:
    return redact_data(copy.deepcopy(value))
