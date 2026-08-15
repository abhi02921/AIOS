"""Condition AST evaluation and templating."""

from __future__ import annotations

import json
import re
from typing import Any

from aios_runtime.errors import InvalidConditionError, PathResolutionError
from aios_runtime.models.contracts import RunState

FORBIDDEN_SEGMENTS = frozenset({"__proto__", "constructor", "prototype"})
TEMPLATE_PATTERN = re.compile(r"\{\{\s*([A-Za-z0-9_.-]+)\s*\}\}")


def resolve_path(source: Any, path: str) -> Any:
    segments = [segment for segment in path.split(".") if segment]
    current: Any = source
    for segment in segments:
        if segment in FORBIDDEN_SEGMENTS:
            raise PathResolutionError(path)
        if current is None or not isinstance(current, dict) or segment not in current:
            raise PathResolutionError(path)
        current = current[segment]
    return current


def _comparable_number(value: Any, field: str) -> float:
    number = float(value) if not isinstance(value, (int, float)) else float(value)
    if not (number == number):  # NaN check without math import
        raise TypeError(f'Condition field "{field}" is not numeric.')
    return number


def _evaluate_leaf(field: str, op: str, expected: Any, state: RunState) -> bool:
    try:
        actual = resolve_path(state.model_dump(), field)
    except PathResolutionError:
        if op == "exists":
            return False
        raise

    match op:
        case "exists":
            return actual is not None
        case "eq":
            return actual == expected
        case "ne":
            return actual != expected
        case "gt":
            return _comparable_number(actual, field) > _comparable_number(expected, field)
        case "gte":
            return _comparable_number(actual, field) >= _comparable_number(expected, field)
        case "lt":
            return _comparable_number(actual, field) < _comparable_number(expected, field)
        case "lte":
            return _comparable_number(actual, field) <= _comparable_number(expected, field)
        case "contains":
            if isinstance(actual, str) and isinstance(expected, str):
                return expected in actual
            if isinstance(actual, list):
                return expected in actual
            raise TypeError(f'Condition field "{field}" cannot use "contains".')
        case "in":
            if not isinstance(expected, list):
                raise TypeError(f'Condition "in" value for "{field}" must be an array.')
            return actual in expected
        case _:
            raise InvalidConditionError(f"Unsupported operator: {op}")


def evaluate_condition(condition: dict[str, Any], state: RunState) -> bool:
    if "all" in condition:
        return all(evaluate_condition(child, state) for child in condition["all"])
    if "any" in condition:
        return any(evaluate_condition(child, state) for child in condition["any"])
    if "field" in condition and "op" in condition:
        return _evaluate_leaf(condition["field"], condition["op"], condition.get("value"), state)
    raise InvalidConditionError(str(condition))


def render_template(template: str, state: RunState) -> str:
    def replacer(match: re.Match[str]) -> str:
        path = match.group(1)
        value = resolve_path(state.model_dump(), path)
        return value if isinstance(value, str) else json.dumps(value, separators=(",", ":"))

    return TEMPLATE_PATTERN.sub(replacer, template)


def apply_input_mapping(mapping: dict[str, str] | None, state: RunState) -> dict[str, Any]:
    if not mapping:
        return {}
    result: dict[str, Any] = {}
    for key, template in mapping.items():
        if "{{" not in template:
            result[key] = template
            continue
        stripped = template.strip()
        if stripped.startswith("{{") and stripped.endswith("}}") and stripped.count("{{") == 1:
            path = stripped[2:-2].strip()
            result[key] = resolve_path(state.model_dump(), path)
        else:
            result[key] = render_template(template, state)
    return result


def render_value(value: Any, state: RunState) -> Any:
    if isinstance(value, dict):
        return {key: render_value(item, state) for key, item in value.items()}
    if isinstance(value, list):
        return [render_value(item, state) for item in value]
    if not isinstance(value, str) or "{{" not in value:
        return value
    stripped = value.strip()
    if stripped.startswith("{{") and stripped.endswith("}}") and stripped.count("{{") == 1:
        return resolve_path(state.model_dump(), stripped[2:-2].strip())
    return render_template(value, state)
