import pytest

from aios_runtime.config import Settings
from aios_runtime.errors import ToolError
from aios_runtime.tools.http_request import validate_http_url


def test_blocks_private_ip() -> None:
    settings = Settings()
    with pytest.raises(ToolError):
        validate_http_url("http://127.0.0.1/admin", settings)


def test_blocks_metadata_ip() -> None:
    settings = Settings()
    with pytest.raises(ToolError):
        validate_http_url("http://169.254.169.254/latest/meta-data", settings)


def test_blocks_localhost_hostname() -> None:
    settings = Settings()
    with pytest.raises(ToolError):
        validate_http_url("http://localhost:8080/", settings)
