"""Validated runtime settings."""

from __future__ import annotations

from pydantic import AliasChoices, Field, field_validator, model_validator
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", env_file_encoding="utf-8", extra="ignore")

    database_url: str = Field(default="postgresql://aios:aios@localhost:5432/aios", alias="DATABASE_URL")
    redis_url: str = Field(default="redis://localhost:6380/0", alias="REDIS_URL")
    phoenix_collector_url: str | None = Field(
        default="http://localhost:6006/v1/traces",
        validation_alias=AliasChoices(
            "PHOENIX_COLLECTOR_ENDPOINT",
            "PHOENIX_COLLECTOR_URL",
        ),
    )

    openai_api_key: str | None = Field(default=None, alias="OPENAI_API_KEY")
    anthropic_api_key: str | None = Field(default=None, alias="ANTHROPIC_API_KEY")
    ollama_base_url: str = Field(default="http://localhost:11434", alias="OLLAMA_BASE_URL")

    worker_consumer_name: str = Field(default="runtime-local", alias="WORKER_CONSUMER_NAME")
    worker_concurrency: int = Field(default=1, alias="WORKER_CONCURRENCY", ge=1, le=1)
    aios_enable_fake_model: bool = Field(default=False, alias="AIOS_ENABLE_FAKE_MODEL")

    lease_ttl_ms: int = Field(default=60_000, alias="LEASE_TTL_MS", ge=5_000)
    heartbeat_interval_ms: int = Field(default=15_000, alias="HEARTBEAT_INTERVAL_MS", ge=1_000)
    job_block_ms: int = Field(default=5_000, alias="JOB_BLOCK_MS", ge=100)
    job_batch_size: int = Field(default=10, alias="JOB_BATCH_SIZE", ge=1, le=100)
    max_job_retries: int = Field(default=5, alias="MAX_JOB_RETRIES", ge=1)
    autoclaim_min_idle_ms: int = Field(default=120_000, alias="AUTOCLAIM_MIN_IDLE_MS", ge=1_000)
    autoclaim_interval_ms: int = Field(default=30_000, alias="AUTOCLAIM_INTERVAL_MS", ge=1_000)
    event_dedup_ttl_seconds: int = Field(
        default=604_800,
        alias="EVENT_DEDUP_TTL_SECONDS",
        ge=3_600,
    )

    guardrail_max_steps: int = Field(
        default=50,
        validation_alias=AliasChoices(
            "AIOS_GUARDRAIL_MAX_STEPS",
            "GUARDRAIL_MAX_STEPS",
        ),
        ge=1,
    )
    guardrail_max_tokens: int = Field(
        default=100_000,
        validation_alias=AliasChoices(
            "AIOS_GUARDRAIL_MAX_TOKENS",
            "GUARDRAIL_MAX_TOKENS",
        ),
        ge=1,
    )
    guardrail_max_cost_usd: float = Field(
        default=2.0,
        validation_alias=AliasChoices(
            "AIOS_GUARDRAIL_MAX_COST_USD",
            "GUARDRAIL_MAX_COST_USD",
        ),
        ge=0,
    )
    guardrail_max_seconds: int = Field(
        default=600,
        validation_alias=AliasChoices(
            "AIOS_GUARDRAIL_MAX_SECONDS",
            "GUARDRAIL_MAX_SECONDS",
        ),
        ge=1,
    )

    http_tool_allow_http: bool = Field(default=False, alias="HTTP_TOOL_ALLOW_HTTP")
    http_tool_allowed_hosts: str = Field(
        default="",
        validation_alias=AliasChoices(
            "AIOS_HTTP_ALLOWED_HOSTS",
            "HTTP_TOOL_ALLOWED_HOSTS",
        ),
    )
    http_tool_max_bytes: int = Field(default=1_048_576, alias="HTTP_TOOL_MAX_BYTES", ge=1)
    http_tool_timeout_seconds: float = Field(default=30.0, alias="HTTP_TOOL_TIMEOUT_SECONDS", ge=1)

    api_host: str = Field(default="0.0.0.0", alias="API_HOST")
    api_port: int = Field(
        default=8000,
        validation_alias=AliasChoices("RUNTIME_PORT", "API_PORT"),
        ge=1,
        le=65535,
    )
    expose_debug_state: bool = Field(default=False, alias="AIOS_EXPOSE_DEBUG_STATE")
    log_level: str = Field(default="INFO", alias="LOG_LEVEL")

    redis_stream_jobs: str = "aios:run:jobs"
    redis_stream_events: str = "aios:run:events"
    redis_stream_jobs_dlq: str = "aios:run:jobs:dlq"
    redis_stream_events_dlq: str = "aios:run:events:dlq"
    redis_channel_control: str = "aios:run:control"
    redis_jobs_group: str = "runtime-workers"
    redis_seq_prefix: str = "aios:run:seq:"
    redis_lease_prefix: str = "aios:run:lease:"
    redis_tool_result_prefix: str = "aios:run:tool-result:"

    @field_validator("log_level")
    @classmethod
    def normalize_log_level(cls, value: str) -> str:
        return value.upper()

    @model_validator(mode="after")
    def validate_lease_timing(self) -> Settings:
        if self.heartbeat_interval_ms * 2 >= self.lease_ttl_ms:
            raise ValueError(
                "HEARTBEAT_INTERVAL_MS must be less than half LEASE_TTL_MS",
            )
        return self

    @property
    def allowed_http_hosts(self) -> set[str]:
        if not self.http_tool_allowed_hosts.strip():
            return set()
        return {host.strip().lower() for host in self.http_tool_allowed_hosts.split(",") if host.strip()}


_settings: Settings | None = None


def get_settings() -> Settings:
    global _settings
    if _settings is None:
        _settings = Settings()
    return _settings


def reset_settings() -> None:
    global _settings
    _settings = None
