import {
  GRAPH_SPEC_SCHEMA_VERSION,
  NODE_REGISTRY,
  NodeType,
  type GraphEdge,
  type GraphNode,
  type GraphSpec,
} from "@aios/shared";

export function createEmptyGraph(name = "Untitled workflow"): GraphSpec {
  const triggerId = "n_trigger";
  return {
    schemaVersion: GRAPH_SPEC_SCHEMA_VERSION,
    meta: { name, description: "" },
    nodes: [
      {
        id: triggerId,
        type: NodeType.TRIGGER,
        label: "Trigger",
        position: { x: 80, y: 200 },
        properties: {
          triggerType: "manual",
          inputSchema: {
            type: "object",
            properties: {
              task: { type: "string", title: "Task" },
            },
          },
        },
      },
    ],
    edges: [],
  };
}

export function createDefaultNode(
  type: GraphNode["type"],
  position: { x: number; y: number },
  index: number,
): GraphNode {
  const id = `n_${type}_${Date.now()}_${index}`;

  switch (type) {
    case NodeType.TRIGGER:
      return {
        id,
        type,
        label: "Trigger",
        position,
        properties: {
          triggerType: "manual",
          inputSchema: { type: "object", properties: {} },
        },
      };
    case NodeType.AGENT:
      return {
        id,
        type,
        label: "Agent",
        position,
        properties: {
          agentRef: { agentId: "", version: "current" },
        },
      };
    case NodeType.TEAM:
      return {
        id,
        type,
        label: "Team",
        position,
        properties: {
          teamRef: { teamId: "" },
          mode: "sequential",
        },
      };
    case NodeType.DECISION:
      return {
        id,
        type,
        label: "Decision",
        position,
        properties: {
          conditions: [
            {
              id: "pass",
              label: "Pass",
              when: { field: "nodes.prev.passed", op: "eq", value: true },
            },
          ],
          defaultHandle: "default",
        },
      };
    case NodeType.LOOP:
      return {
        id,
        type,
        label: "Loop",
        position,
        properties: {
          mode: "count",
          count: 3,
          maxIterations: 10,
        },
      };
    case NodeType.PARALLEL:
      return {
        id,
        type,
        label: "Parallel",
        position,
        properties: {
          branches: [
            { id: "branch_a", label: "Branch A" },
            { id: "branch_b", label: "Branch B" },
          ],
          joinNodeId: "",
          failurePolicy: "fail_fast",
          joinPolicy: "all",
        },
      };
    case NodeType.HUMAN_APPROVAL:
      return {
        id,
        type,
        label: "Human Approval",
        position,
        properties: {
          title: "Review required",
          instructions: "Please review and approve or reject.",
        },
      };
    case NodeType.TOOL:
      return {
        id,
        type,
        label: "Tool",
        position,
        properties: {
          toolId: "",
          config: {},
        },
      };
  }
}

export function isValidConnection(
  sourceNode: GraphNode,
  sourceHandle: string | null | undefined,
  targetNode: GraphNode,
): { valid: boolean; message?: string } {
  if (sourceNode.id === targetNode.id) {
    return { valid: false, message: "Cannot connect a node to itself." };
  }
  if (targetNode.type === NodeType.TRIGGER) {
    return {
      valid: false,
      message: "Trigger nodes cannot have incoming edges.",
    };
  }
  const outputHandle = sourceHandle ?? "default";
  const allowedHandles =
    NODE_REGISTRY[sourceNode.type].outputHandles(sourceNode);
  if (!allowedHandles.includes(outputHandle)) {
    return {
      valid: false,
      message: `"${outputHandle}" is not a valid output for ${sourceNode.label}.`,
    };
  }
  return { valid: true };
}

export function graphSpecToFlow(spec: GraphSpec) {
  return {
    nodes: spec.nodes.map((node) => ({
      id: node.id,
      type: node.type,
      position: node.position,
      data: { graphNode: node },
    })),
    edges: spec.edges.map((edge) => ({
      id: edge.id,
      source: edge.source,
      target: edge.target,
      sourceHandle: edge.sourceHandle ?? undefined,
      type: "smoothstep",
    })),
  };
}

export function flowToGraphSpec(
  spec: GraphSpec,
  nodes: Array<{
    id: string;
    position: { x: number; y: number };
    data: { graphNode: GraphNode };
  }>,
  edges: Array<{
    id: string;
    source: string;
    target: string;
    sourceHandle?: string | null;
  }>,
): GraphSpec {
  return {
    ...spec,
    nodes: nodes.map((n) => ({
      ...n.data.graphNode,
      id: n.id,
      position: n.position,
    })),
    edges: edges.map((e) => ({
      id: e.id,
      source: e.source,
      target: e.target,
      sourceHandle: e.sourceHandle ?? null,
    })) as GraphEdge[],
  };
}

export function generateEdgeId(
  source: string,
  target: string,
  handle?: string | null,
) {
  return `e_${source}_${handle ?? "default"}_${target}`;
}
