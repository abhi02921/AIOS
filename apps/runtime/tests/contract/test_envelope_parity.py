import json
from pathlib import Path

import jsonschema
import pytest

from aios_runtime.models.contracts import RunEventEnvelope, RunJobEnvelope

SCHEMA_PATH = Path(__file__).resolve().parents[4] / "packages/shared/schema/redis-envelope.schema.json"
GOLDEN_GRAPH = Path(__file__).resolve().parents[4] / "packages/shared/test/fixtures/all-nodes.graph.json"


@pytest.fixture(scope="module")
def envelope_schema() -> dict:
    return json.loads(SCHEMA_PATH.read_text())


def test_job_envelope_matches_schema(envelope_schema: dict) -> None:
    job = RunJobEnvelope.model_validate(
        {
            "schemaVersion": "1.0",
            "jobId": "019bbf7a-5c01-7d63-9ab7-a7fa83d4a991",
            "type": "start",
            "runId": "01900000-0000-7000-8000-000000000010",
            "workflowVersionId": "01900000-0000-7000-8000-000000000011",
            "resolvedSpec": {
                "graphSpec": json.loads(GOLDEN_GRAPH.read_text()),
                "agentPins": {},
                "teamSnapshots": {},
                "toolSnapshots": {},
            },
            "inputs": {"task": "demo"},
            "traceId": "019bbf7a5c017d639ab7a7fa83d4a912",
            "enqueuedAt": "2026-07-22T00:00:00.000Z",
        }
    )
    jsonschema.validate(job.model_dump(mode="json", exclude_none=True), envelope_schema["$defs"]["runJobEnvelope"])


def test_event_envelope_matches_schema(envelope_schema: dict) -> None:
    event = RunEventEnvelope.model_validate(
        {
            "schemaVersion": "1.0",
            "eventId": "019bbf7a-5c01-7d63-9ab7-a7fa83d4a992",
            "runId": "01900000-0000-7000-8000-000000000010",
            "sequence": 1,
            "type": "step.started",
            "occurredAt": "2026-07-22T00:00:00.000Z",
            "traceId": "019bbf7a5c017d639ab7a7fa83d4a912",
            "data": {"stepId": "s1", "nodeId": "n1", "nodeType": "agent", "name": "Agent"},
        }
    )
    jsonschema.validate(event.model_dump(mode="json", exclude_none=True), envelope_schema["$defs"]["runEventEnvelope"])
