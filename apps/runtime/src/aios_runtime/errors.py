"""Runtime error taxonomy."""

from __future__ import annotations


class AiosRuntimeError(Exception):
    """Base runtime error."""


class RetryableError(AiosRuntimeError):
    """Job should remain pending for XAUTOCLAIM."""


class TerminalError(AiosRuntimeError):
    """Unrecoverable failure; ack job after surfacing."""


class CanceledError(AiosRuntimeError):
    """Run canceled cooperatively."""


class BudgetExceededError(TerminalError):
    """Guardrail budget exceeded."""


class LeaseNotAcquiredError(RetryableError):
    """Another worker holds the run lease."""


class ToolError(TerminalError):
    """Tool invocation failed."""


class ProviderError(AiosRuntimeError):
    """Model provider error."""

    def __init__(self, message: str, *, retryable: bool = False) -> None:
        super().__init__(message)
        self.retryable = retryable


class PathResolutionError(AiosRuntimeError):
    """Template or condition path resolution failed."""

    def __init__(self, path: str) -> None:
        super().__init__(f'Unable to resolve path "{path}".')
        self.path = path


class InvalidConditionError(AiosRuntimeError):
    """Malformed condition AST."""
