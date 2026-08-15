"""OpenTelemetry export to Phoenix."""

from __future__ import annotations

import secrets
from collections.abc import Iterator
from contextlib import contextmanager
from typing import Any

from opentelemetry import trace
from opentelemetry.exporter.otlp.proto.http.trace_exporter import OTLPSpanExporter
from opentelemetry.sdk.resources import Resource
from opentelemetry.sdk.trace import TracerProvider
from opentelemetry.sdk.trace.export import BatchSpanProcessor
from opentelemetry.trace import (
    NonRecordingSpan,
    SpanContext,
    TraceFlags,
    set_span_in_context,
)

from aios_runtime.config import Settings
from aios_runtime.telemetry.redaction import redact_data

_tracer_provider: TracerProvider | None = None


def init_tracer(settings: Settings) -> None:
    global _tracer_provider
    if _tracer_provider is not None:
        return
    resource = Resource.create({"service.name": "aios-runtime"})
    provider = TracerProvider(resource=resource)
    if settings.phoenix_collector_url:
        exporter = OTLPSpanExporter(endpoint=settings.phoenix_collector_url)
        provider.add_span_processor(BatchSpanProcessor(exporter))
    trace.set_tracer_provider(provider)
    _tracer_provider = provider


def get_tracer(name: str = "aios_runtime") -> trace.Tracer:
    return trace.get_tracer(name)


@contextmanager
def span(
    name: str,
    *,
    trace_id: str | None = None,
    attributes: dict[str, Any] | None = None,
) -> Iterator[trace.Span]:
    tracer = get_tracer()
    attrs = redact_data(attributes or {})
    parent_context = None
    if trace_id:
        attrs["trace_id"] = trace_id
        try:
            parsed_trace_id = int(trace_id.replace("-", ""), 16)
            if 0 < parsed_trace_id < 2**128:
                span_id = int.from_bytes(secrets.token_bytes(8), "big") or 1
                parent_context = set_span_in_context(
                    NonRecordingSpan(
                        SpanContext(
                            trace_id=parsed_trace_id,
                            span_id=span_id,
                            is_remote=True,
                            trace_flags=TraceFlags(TraceFlags.SAMPLED),
                        )
                    )
                )
        except ValueError:
            parent_context = None
    with tracer.start_as_current_span(
        name,
        context=parent_context,
        attributes=attrs,
    ) as current:
        yield current


def shutdown_tracer() -> None:
    global _tracer_provider
    if _tracer_provider is not None:
        _tracer_provider.shutdown()
        _tracer_provider = None
