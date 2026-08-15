"""Pydantic contracts mirroring @aios/shared types."""

from __future__ import annotations

from datetime import datetime
from typing import Any, Literal

from pydantic import BaseModel, ConfigDict, Field


class Guardrails(BaseModel):
    maxSteps: int | None = None
    maxTokens: int | None = None
    maxCostUsd: float | None = None
    maxSeconds: int | None = None


class GraphMeta(BaseModel):
    name: str
    description: str | None = None
    guardrails: Guardrails | None = None


class NodePosition(BaseModel):
    x: float
    y: float


class GraphEdge(BaseModel):
    id: str
    source: str
    target: str
    sourceHandle: str | None = None


class GraphNode(BaseModel):
    model_config = ConfigDict(extra="allow")

    id: str
    type: str
    label: str | None = None
    position: NodePosition
    properties: dict[str, Any] = Field(default_factory=dict)


class GraphSpec(BaseModel):
    model_config = ConfigDict(extra="forbid")

    schemaVersion: Literal["1.0"]
    meta: GraphMeta
    nodes: list[GraphNode]
    edges: list[GraphEdge]


class TokenUsage(BaseModel):
    prompt: int = 0
    completion: int = 0
    total: int = 0


class SessionMessage(BaseModel):
    role: Literal["system", "user", "assistant", "tool"]
    content: str
    name: str | None = None
    toolCallId: str | None = None


class RunMeta(BaseModel):
    runId: str
    workflowVersionId: str
    schemaVersion: Literal["1.0"] = "1.0"
    startedAt: str
    steps: int = 0
    tokens: TokenUsage = Field(default_factory=TokenUsage)
    costUsd: float = 0.0
    traceId: str
    loopCounters: dict[str, int] = Field(default_factory=dict)
    sessionMemory: dict[str, list[dict[str, Any]]] = Field(default_factory=dict)


class RunState(BaseModel):
    input: dict[str, Any] = Field(default_factory=dict)
    nodes: dict[str, Any] = Field(default_factory=dict)
    meta: RunMeta
    runtime: dict[str, Any] = Field(default_factory=dict)


class ToolSnapshot(BaseModel):
    toolId: str
    key: str
    kind: Literal["builtin", "http", "mcp"]
    config: dict[str, Any] = Field(default_factory=dict)
    configSchema: dict[str, Any] | None = None
    mcpUrl: str | None = None
    connectorId: str | None = None


class AgentVersionSnapshot(BaseModel):
    agentId: str
    agentVersionId: str
    role: str | None = None
    goal: str | None = None
    systemPrompt: str
    modelProvider: Literal["openai", "anthropic", "ollama", "fake"]
    modelId: str
    temperature: float | None = None
    maxTokens: int | None = None
    supportsTemperature: bool | None = None
    supportsMaxTokens: bool | None = None
    memoryType: Literal["none", "session"] = "none"
    retryMax: int = 2
    retryBackoffMs: int = 500
    timeoutSeconds: int | None = None
    guardrails: Guardrails = Field(default_factory=Guardrails)
    tools: list[ToolSnapshot] = Field(default_factory=list)


class TeamMemberSnapshot(BaseModel):
    agentId: str
    agentVersionId: str
    roleInTeam: str
    position: int


class TeamSnapshot(BaseModel):
    teamId: str
    name: str
    supervisorConfig: dict[str, Any] = Field(default_factory=dict)
    members: list[TeamMemberSnapshot] = Field(default_factory=list)


class ResolvedSpec(BaseModel):
    model_config = ConfigDict(extra="forbid")

    graphSpec: GraphSpec
    agentPins: dict[str, AgentVersionSnapshot] = Field(default_factory=dict)
    teamSnapshots: dict[str, TeamSnapshot] = Field(default_factory=dict)
    toolSnapshots: dict[str, ToolSnapshot] = Field(default_factory=dict)


class ApprovalDecision(BaseModel):
    model_config = ConfigDict(extra="forbid")

    approvalId: str
    action: Literal["approve", "reject", "edit"]
    editedPayload: Any | None = None
    comment: str | None = None
    idempotencyKey: str


class RunJobEnvelope(BaseModel):
    model_config = ConfigDict(extra="forbid")

    schemaVersion: Literal["1.0"]
    jobId: str
    type: Literal["start", "resume", "cancel"]
    runId: str
    workflowVersionId: str | None = None
    resolvedSpec: ResolvedSpec | None = None
    inputs: dict[str, Any] | None = None
    decision: ApprovalDecision | None = None
    traceId: str
    enqueuedAt: datetime


class RunEventEnvelope(BaseModel):
    model_config = ConfigDict(extra="forbid")

    schemaVersion: Literal["1.0"] = "1.0"
    eventId: str
    runId: str
    sequence: int
    type: Literal[
        "run.status_changed",
        "step.started",
        "step.progress",
        "step.finished",
        "approval.requested",
        "run.finished",
    ]
    occurredAt: datetime
    traceId: str
    workerId: str | None = None
    data: dict[str, Any] = Field(default_factory=dict)
