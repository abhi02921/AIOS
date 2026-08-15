"""SSRF-safe HTTP tool."""

from __future__ import annotations

import ipaddress
import socket
from dataclasses import dataclass
from typing import Any
from urllib.parse import urlparse

import httpx

from aios_runtime.config import Settings
from aios_runtime.errors import ToolError
from aios_runtime.telemetry.redaction import redact_copy

BLOCKED_HOSTNAMES = frozenset({"localhost", "metadata.google.internal"})


@dataclass(frozen=True)
class HttpRequestConfig:
    url: str
    method: str = "GET"
    headers: dict[str, str] | None = None
    body: Any | None = None
    timeout_seconds: float | None = None


def _is_blocked_ip(address: ipaddress.IPv4Address | ipaddress.IPv6Address) -> bool:
    return (
        address.is_private
        or address.is_loopback
        or address.is_link_local
        or address.is_reserved
        or address.is_multicast
        or str(address) == "169.254.169.254"
    )


def validate_http_url(url: str, settings: Settings) -> None:
    parsed = urlparse(url)
    if parsed.scheme not in {"http", "https"}:
        raise ToolError(f"Unsupported URL scheme: {parsed.scheme}")
    if parsed.scheme == "http" and not settings.http_tool_allow_http:
        raise ToolError("HTTP URLs are disabled.")
    hostname = (parsed.hostname or "").lower()
    if not hostname:
        raise ToolError("URL hostname is required.")
    if parsed.username or parsed.password:
        raise ToolError("Credentials in URLs are not allowed.")
    if hostname in BLOCKED_HOSTNAMES or hostname.endswith(".internal") or hostname.endswith(".local"):
        raise ToolError(f"Blocked hostname: {hostname}")
    if not settings.allowed_http_hosts:
        raise ToolError("HTTP tool is disabled until an explicit host allowlist is configured.")
    if hostname not in settings.allowed_http_hosts:
        raise ToolError(f"Hostname not allowlisted: {hostname}")
    try:
        infos = socket.getaddrinfo(hostname, parsed.port or (443 if parsed.scheme == "https" else 80))
    except socket.gaierror as exc:
        raise ToolError(f"DNS resolution failed for {hostname}.") from exc
    for info in infos:
        ip = ipaddress.ip_address(info[4][0])
        if _is_blocked_ip(ip):
            raise ToolError(f"Blocked destination IP: {ip}")


async def execute_http_request(config: HttpRequestConfig, settings: Settings) -> dict[str, Any]:
    validate_http_url(config.url, settings)
    method = config.method.upper()
    if method not in {"GET", "POST", "PUT", "PATCH", "DELETE"}:
        raise ToolError(f"Unsupported HTTP method: {method}")
    blocked_headers = {"host", "authorization", "cookie", "x-api-key"}
    headers = {key: value for key, value in (config.headers or {}).items() if key.lower() not in blocked_headers}
    timeout = min(config.timeout_seconds or settings.http_tool_timeout_seconds, 60.0)
    async with (
        httpx.AsyncClient(timeout=timeout, follow_redirects=False) as client,
        client.stream(
            method,
            config.url,
            headers=headers,
            json=config.body if isinstance(config.body, (dict, list)) else None,
            content=None if isinstance(config.body, (dict, list)) else config.body,
        ) as response,
    ):
        content_length = response.headers.get("content-length")
        if content_length and int(content_length) > settings.http_tool_max_bytes:
            raise ToolError("HTTP response exceeds the configured size limit.")
        chunks: list[bytes] = []
        received = 0
        async for chunk in response.aiter_bytes():
            received += len(chunk)
            if received > settings.http_tool_max_bytes:
                raise ToolError("HTTP response exceeds the configured size limit.")
            chunks.append(chunk)
        content = b"".join(chunks)
        response_headers = dict(response.headers)
        status_code = response.status_code
    return redact_copy(
        {
            "statusCode": status_code,
            "headers": response_headers,
            "body": content.decode("utf-8", errors="replace"),
        }
    )
