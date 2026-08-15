import pytest

from aios_runtime.config import Settings
from aios_runtime.events.emitter import EventEmitter
from aios_runtime.models.contracts import GraphMeta, GraphSpec, ResolvedSpec, RunJobEnvelope
from tests.fakes.redis import FakeRedis


@pytest.mark.asyncio
async def test_event_sequence_monotonic(settings: Settings) -> None:
    redis = FakeRedis()
    emitter = EventEmitter(redis, settings, "worker-1")  # type: ignore[arg-type]
    first = await emitter.emit(
        run_id="01900000-0000-7000-8000-000000000010",
        trace_id="019bbf7a5c017d639ab7a7fa83d4a912",
        event_type="step.started",
        data={"stepId": "s1", "nodeId": "n1", "nodeType": "trigger", "name": "Trigger"},
    )
    second = await emitter.emit(
        run_id="01900000-0000-7000-8000-000000000010",
        trace_id="019bbf7a5c017d639ab7a7fa83d4a912",
        event_type="step.finished",
        data={"stepId": "s1", "status": "succeeded", "tokens": 0, "costUsd": 0, "latencyMs": 1},
    )
    assert first.sequence == 1
    assert second.sequence == 2
    events = redis.dump_stream(settings.redis_stream_events)
    assert [event["sequence"] for event in events] == [1, 2]


@pytest.mark.asyncio
async def test_event_dedup_is_atomic_and_does_not_create_sequence_gaps(
    settings: Settings,
) -> None:
    redis = FakeRedis()
    emitter = EventEmitter(redis, settings, "worker-1")  # type: ignore[arg-type]
    first = await emitter.emit(
        run_id="01900000-0000-7000-8000-000000000010",
        trace_id="019bbf7a5c017d639ab7a7fa83d4a912",
        event_type="step.started",
        data={"stepId": "s1", "nodeId": "n1"},
        dedup_key="run:n1:started",
    )
    duplicate = await emitter.emit(
        run_id=first.runId,
        trace_id=first.traceId,
        event_type="step.started",
        data={"stepId": "different", "nodeId": "n1"},
        dedup_key="run:n1:started",
    )
    following = await emitter.emit(
        run_id=first.runId,
        trace_id=first.traceId,
        event_type="step.finished",
        data={"stepId": "s1", "status": "succeeded"},
    )

    assert duplicate.eventId == first.eventId
    assert duplicate.data["stepId"] == "s1"
    assert following.sequence == 2
    assert len(redis.dump_stream(settings.redis_stream_events)) == 2


@pytest.mark.asyncio
async def test_job_envelope_roundtrip(settings: Settings) -> None:
    job = RunJobEnvelope(
        schemaVersion="1.0",
        jobId="019bbf7a-5c01-7d63-9ab7-a7fa83d4a991",
        type="start",
        runId="01900000-0000-7000-8000-000000000010",
        workflowVersionId="01900000-0000-7000-8000-000000000011",
        resolvedSpec=ResolvedSpec(
            graphSpec=GraphSpec(
                schemaVersion="1.0",
                meta=GraphMeta(name="x"),
                nodes=[],
                edges=[],
            )
        ),
        inputs={"task": "x"},
        traceId="019bbf7a5c017d639ab7a7fa83d4a912",
        enqueuedAt="2026-07-22T00:00:00.000Z",
    )
    payload = job.model_dump_json()
    restored = RunJobEnvelope.model_validate_json(payload)
    assert restored.jobId == job.jobId
