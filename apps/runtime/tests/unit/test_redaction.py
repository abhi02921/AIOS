from aios_runtime.telemetry.redaction import redact_data


def test_redacts_sensitive_keys() -> None:
    payload = {
        "authorization": "secret",
        "accessToken": "secret-token",
        "message": "hello",
        "tokens": 42,
        "maxTokens": 100,
    }
    redacted = redact_data(payload)
    assert redacted["authorization"] == "[REDACTED]"
    assert redacted["accessToken"] == "[REDACTED]"
    assert redacted["message"] == "hello"
    assert redacted["tokens"] == 42
    assert redacted["maxTokens"] == 100
