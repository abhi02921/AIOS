import { describe, expect, it } from "vitest";
import {
  validateGraphSpec,
  GRAPH_SPEC_SCHEMA_VERSION,
  NodeType,
} from "@aios/shared";
import {
  createEmptyGraph,
  isValidConnection,
  createDefaultNode,
} from "@/lib/graph/defaults";
import { RunEventStore } from "@/lib/realtime/event-store";
import type { WsRunEventEnvelope } from "@/lib/realtime/event-store";

describe("graph defaults", () => {
  it("creates a valid empty graph with one trigger", () => {
    const graph = createEmptyGraph("Test");
    expect(graph.schemaVersion).toBe(GRAPH_SPEC_SCHEMA_VERSION);
    expect(graph.nodes).toHaveLength(1);
    expect(graph.nodes[0]?.type).toBe(NodeType.TRIGGER);
    const result = validateGraphSpec(graph);
    expect(result.valid).toBe(true);
  });

  it("rejects trigger to trigger self connection targets", () => {
    const trigger = createDefaultNode(NodeType.TRIGGER, { x: 0, y: 0 }, 0);
    const agent = createDefaultNode(NodeType.AGENT, { x: 100, y: 0 }, 1);
    expect(isValidConnection(trigger, "default", agent).valid).toBe(true);
    expect(isValidConnection(agent, "default", trigger).valid).toBe(false);
  });
});

describe("RunEventStore", () => {
  it("deduplicates events by eventId", () => {
    const store = new RunEventStore("run-1");
    const event: WsRunEventEnvelope = {
      schemaVersion: "1.0",
      eventId: "evt-1",
      runId: "run-1",
      sequence: 1,
      type: "step.started",
      occurredAt: new Date().toISOString(),
      traceId: "trace-1",
      data: { nodeId: "n1" },
    };
    expect(store.ingest(event)).toBe("accepted");
    expect(store.ingest(event)).toBe("duplicate");
    expect(store.getEvents()).toHaveLength(1);
  });

  it("detects sequence gaps", () => {
    const store = new RunEventStore("run-1");
    const first: WsRunEventEnvelope = {
      schemaVersion: "1.0",
      eventId: "evt-1",
      runId: "run-1",
      sequence: 1,
      type: "step.started",
      occurredAt: new Date().toISOString(),
      traceId: "trace-1",
      data: {},
    };
    const skipped: WsRunEventEnvelope = {
      ...first,
      eventId: "evt-3",
      sequence: 3,
    };
    expect(store.ingest(first)).toBe("accepted");
    expect(store.ingest(skipped)).toBe("gap");
    expect(store.hasGap(3)).toBe(true);
  });
});
