import httpx
import pytest

from aios_runtime.config import Settings
from aios_runtime.errors import ToolError
from aios_runtime.models.contracts import ToolSnapshot
from aios_runtime.tools.mcp import McpInvoker
from aios_runtime.tools.registry import ToolRegistry


@pytest.mark.asyncio
async def test_mcp_invoke_calls_remote_tool() -> None:
    url = "https://mcp.example.com/mcp"
    transport = httpx.MockTransport(
        lambda request: httpx.Response(
            200,
            json={"jsonrpc": "2.0", "id": 1, "result": {"content": [{"type": "text", "text": "ok"}]}},
        )
    )
    async with httpx.AsyncClient(transport=transport) as client:
        registry = ToolRegistry(Settings(), mcp=McpInvoker(http=client))
        result = await registry.invoke(
            ToolSnapshot(
                toolId="t1",
                key="github__list_issues",
                kind="mcp",
                mcpUrl=url,
                config={"accessToken": "gho_test"},
            ),
            {"repo": "aios"},
        )
    assert result["content"][0]["text"] == "ok"


@pytest.mark.asyncio
async def test_mcp_invoker_surfaces_jsonrpc_errors() -> None:
    url = "https://mcp.example.com/mcp"

    def handler(request: httpx.Request) -> httpx.Response:
        payload = request.read()
        if b"tools/call" in payload:
            return httpx.Response(
                200,
                json={"jsonrpc": "2.0", "id": 1, "error": {"message": "disconnected"}},
            )
        return httpx.Response(200, json={"jsonrpc": "2.0", "id": 1, "result": {}})

    async with httpx.AsyncClient(transport=httpx.MockTransport(handler)) as client:
        invoker = McpInvoker(http=client)
        with pytest.raises(ToolError, match="disconnected"):
            await invoker.call_tool(url, "token", "list_issues", {})
