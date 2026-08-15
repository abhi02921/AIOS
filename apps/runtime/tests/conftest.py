"""Shared pytest fixtures."""

from __future__ import annotations

import pytest

from aios_runtime.config import Settings, reset_settings


@pytest.fixture(autouse=True)
def _enable_fake_model(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("AIOS_ENABLE_FAKE_MODEL", "true")
    monkeypatch.setenv("DATABASE_URL", "memory://")
    reset_settings()


@pytest.fixture
def settings() -> Settings:
    reset_settings()
    return Settings()
