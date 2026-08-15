"""Built-in deterministic tools."""

from __future__ import annotations

import json
from collections.abc import Awaitable, Callable
from typing import Any

from aios_runtime.config import Settings
from aios_runtime.tools.http_request import HttpRequestConfig, execute_http_request

ToolHandler = Callable[[dict[str, Any], Settings], Awaitable[dict[str, Any]]]


async def json_transform_tool(config: dict[str, Any], _settings: Settings) -> dict[str, Any]:
    operation = config.get("operation")
    source = config.get("input", config.get("source"))
    if operation == "stringify":
        return {
            "result": json.dumps(
                source,
                sort_keys=True,
                separators=(",", ":"),
            )
        }
    if operation == "pick":
        fields = config.get("fields", [])
        if not isinstance(source, dict) or not isinstance(fields, list):
            raise ValueError("pick requires an object input and fields array")
        return {"result": {str(field): source[str(field)] for field in fields if str(field) in source}}
    if operation == "merge":
        value = config.get("value")
        if not isinstance(source, dict) or not isinstance(value, dict):
            raise ValueError("merge requires object input and value")
        return {"result": {**source, **value}}

    template = config.get("template", {})
    if isinstance(source, str):
        source = json.loads(source)
    if isinstance(template, str):
        template = json.loads(template)
    return {"result": _merge_template(source, template)}


def _merge_template(source: Any, template: Any) -> Any:
    if isinstance(template, dict):
        return {key: _merge_template(source, value) for key, value in template.items()}
    if isinstance(template, str) and template.startswith("$."):
        return _resolve_json_path(source, template[2:])
    return template


def _resolve_json_path(source: Any, path: str) -> Any:
    current = source
    for segment in path.split("."):
        if segment == "":
            continue
        if not isinstance(current, dict):
            raise KeyError(path)
        current = current[segment]
    return current


async def http_request_tool(config: dict[str, Any], settings: Settings) -> dict[str, Any]:
    return await execute_http_request(
        HttpRequestConfig(
            url=str(config["url"]),
            method=str(config.get("method", "GET")),
            headers=config.get("headers"),
            body=config.get("body"),
            timeout_seconds=config.get("timeoutSeconds"),
        ),
        settings,
    )


BUILTIN_TOOLS: dict[str, ToolHandler] = {
    "json_transform": json_transform_tool,
    "http_request": http_request_tool,
}
