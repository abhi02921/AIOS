"""Tool registry."""

from __future__ import annotations

from typing import Any

from aios_runtime.config import Settings
from aios_runtime.errors import ToolError
from aios_runtime.models.contracts import ToolSnapshot
from aios_runtime.tools.builtins import BUILTIN_TOOLS
from aios_runtime.tools.mcp import McpInvoker


class ToolRegistry:
    def __init__(self, settings: Settings, mcp: McpInvoker | None = None) -> None:
        self._settings = settings
        self._mcp = mcp or McpInvoker()

    async def invoke(self, snapshot: ToolSnapshot, inputs: dict[str, Any]) -> dict[str, Any]:
        config = {**snapshot.config, **inputs}
        if snapshot.kind == "mcp":
            url = snapshot.mcpUrl or config.get("mcpUrl")
            if not isinstance(url, str) or not url:
                raise ToolError(f"MCP tool {snapshot.key} is missing mcpUrl")
            access_token = config.get("accessToken")
            token = access_token if isinstance(access_token, str) else None
            arguments = {
                key: value
                for key, value in config.items()
                if key not in {"accessToken", "mcpUrl", "connectionId"}
            }
            mcp_name = snapshot.key.split("__", 1)[-1]
            return await self._mcp.call_tool(url, token, mcp_name, arguments)

        key = snapshot.key or snapshot.toolId
        handler = BUILTIN_TOOLS.get(key)
        if handler is None:
            raise ToolError(f"Unknown tool: {key}")
        return await handler(config, self._settings)
