from aios_runtime.models.contracts import RunMeta, RunState, TokenUsage
from aios_runtime.state.condition import evaluate_condition, render_template, resolve_path


def _state(**overrides) -> RunState:
    base = RunState(
        input={"task": "ship", "repeat": True},
        nodes={"qa": {"passed": True, "severity": "low"}},
        meta=RunMeta(
            runId="019bbf7a-5c01-7d63-9ab7-a7fa83d4a910",
            workflowVersionId="019bbf7a-5c01-7d63-9ab7-a7fa83d4a911",
            startedAt="2026-07-22T00:00:00.000Z",
            steps=2,
            tokens=TokenUsage(prompt=10, completion=5, total=15),
            traceId="019bbf7a5c017d639ab7a7fa83d4a912",
        ),
    )
    if overrides:
        return base.model_copy(update=overrides)
    return base


def test_nested_condition_evaluation() -> None:
    state = _state()
    assert (
        evaluate_condition(
            {
                "all": [
                    {"field": "nodes.qa.passed", "op": "eq", "value": True},
                    {
                        "any": [
                            {"field": "meta.steps", "op": "lt", "value": 3},
                            {"field": "input.missing", "op": "exists"},
                        ]
                    },
                ]
            },
            state,
        )
        is True
    )


def test_template_rendering() -> None:
    state = _state()
    assert render_template("Task: {{input.task}}", state) == "Task: ship"


def test_prototype_pollution_blocked() -> None:
    state = _state()
    try:
        resolve_path(state.model_dump(), "input.constructor.value")
        raised = False
    except Exception:
        raised = True
    assert raised
