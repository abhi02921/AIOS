"""Generic Streamable HTTP MCP client. No vendor-specific logic."""

from __future__ import annotations

import json
from typing import Any

import httpx

from aios_runtime.errors import ToolError


class McpInvoker:
    def __init__(self, http: httpx.AsyncClient | None = None) -> None:
        self._http = http

    async def call_tool(
        self,
        url: str,
        access_token: str | None,
        name: str,
        arguments: dict[str, Any],
        *,
        idempotency_key: str | None = None,
    ) -> dict[str, Any]:
        headers = {
            "Accept": "application/json, text/event-stream",
            "Content-Type": "application/json",
        }
        if access_token:
            headers["Authorization"] = f"Bearer {access_token}"
        if idempotency_key:
            headers["Idempotency-Key"] = idempotency_key

        await self._rpc(url, headers, "initialize", {
            "protocolVersion": "2025-03-26",
            "capabilities": {},
            "clientInfo": {"name": "aios", "version": "0.1.0"},
        })
        await self._rpc(url, headers, "notifications/initialized", {}, notification=True)
        result = await self._rpc(url, headers, "tools/call", {"name": name, "arguments": arguments})
        if not isinstance(result, dict):
            return {"result": result}
        return result

    async def _rpc(
        self,
        url: str,
        headers: dict[str, str],
        method: str,
        params: dict[str, Any],
        *,
        notification: bool = False,
    ) -> Any:
        payload: dict[str, Any] = {"jsonrpc": "2.0", "method": method, "params": params}
        if not notification:
            payload["id"] = 1
        try:
            if self._http is not None:
                response = await self._http.post(url, headers=headers, json=payload)
            else:
                async with httpx.AsyncClient(timeout=30.0) as client:
                    response = await client.post(url, headers=headers, json=payload)
        except httpx.HTTPError as exc:
            raise ToolError(f"MCP {method} request failed: {exc}") from exc
        if response.status_code >= 400:
            raise ToolError(f"MCP {method} failed with HTTP {response.status_code}")
        if notification:
            return None
        body = _parse_mcp_body(response)
        if body.get("error"):
            error = body["error"]
            message = error.get("message") if isinstance(error, dict) else str(error)
            raise ToolError(f"MCP {method}: {message}")
        return body.get("result")


def _parse_mcp_body(response: httpx.Response) -> dict[str, Any]:
    content_type = response.headers.get("content-type", "")
    text = response.text
    if "text/event-stream" in content_type:
        for line in text.splitlines():
            stripped = line.strip()
            if stripped.startswith("data:"):
                parsed = json.loads(stripped[5:].strip())
                if isinstance(parsed, dict):
                    return parsed
        raise ToolError("MCP SSE response had no data")
    parsed = json.loads(text)
    if not isinstance(parsed, dict):
        raise ToolError("MCP response was not a JSON object")
    return parsed
