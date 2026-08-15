"use client";

import {
  Background,
  Controls,
  MiniMap,
  ReactFlow,
  ReactFlowProvider,
  addEdge,
  applyEdgeChanges,
  applyNodeChanges,
  useEdgesState,
  useNodesState,
  useReactFlow,
  type Connection,
  type Edge,
  type EdgeChange,
  type Node,
  type NodeChange,
} from "@xyflow/react";
import {
  NODE_REGISTRY,
  NodeType,
  validateGraphSpec,
  type GraphNode,
  type NodeType as NodeTypeValue,
} from "@aios/shared";
import { useTheme } from "next-themes";
import { useCallback, useEffect, useMemo, useRef } from "react";
import {
  createDefaultNode,
  flowToGraphSpec,
  generateEdgeId,
  graphSpecToFlow,
  isValidConnection as checkConnection,
} from "@/lib/graph/defaults";
import { useCanvasStore } from "@/stores/canvas-store";
import { workflowNodeTypes } from "@/components/workflow/workflow-node";
import { KEYBOARD_NODE_MAP } from "@/components/workflow/node-palette";
import { isNodeInvalid } from "@/components/workflow/validation-console";

type CanvasNode = ReturnType<typeof graphSpecToFlow>["nodes"][number];
type CanvasEdge = ReturnType<typeof graphSpecToFlow>["edges"][number];

function CanvasInner({
  readOnly = false,
  nodeStatuses,
}: {
  readOnly?: boolean;
  nodeStatuses?: Record<string, string>;
}) {
  const graphSpec = useCanvasStore((s) => s.graphSpec);
  const workflowId = useCanvasStore((s) => s.workflowId);
  const validationErrors = useCanvasStore((s) => s.validationErrors);
  const selectedNodeId = useCanvasStore((s) => s.selectedNodeId);
  const setGraphSpec = useCanvasStore((s) => s.setGraphSpec);
  const setSelectedNodeId = useCanvasStore((s) => s.setSelectedNodeId);
  const setValidationErrors = useCanvasStore((s) => s.setValidationErrors);
  const pendingNodeType = useCanvasStore((s) => s.pendingNodeType);
  const clearPendingNode = useCanvasStore((s) => s.clearPendingNode);

  const initial = useMemo(
    () => (graphSpec ? graphSpecToFlow(graphSpec) : { nodes: [], edges: [] }),
    [graphSpec],
  );

  const [nodes, setNodes, onNodesChange] = useNodesState(initial.nodes);
  const [edges, setEdges, onEdgesChange] = useEdgesState(initial.edges);
  const { screenToFlowPosition, fitView } = useReactFlow();
  const { resolvedTheme } = useTheme();
  const fittedWorkflowRef = useRef<string | null>(null);

  useEffect(() => {
    if (!graphSpec) return;
    const flow = graphSpecToFlow(graphSpec);
    setNodes(flow.nodes);
    setEdges(flow.edges);
    if (fittedWorkflowRef.current !== workflowId) {
      fittedWorkflowRef.current = workflowId;
      const frame = window.requestAnimationFrame(() =>
        fitView({ padding: 0.2 }),
      );
      return () => window.cancelAnimationFrame(frame);
    }
  }, [graphSpec, workflowId, setNodes, setEdges, fitView]);

  const syncToStore = useCallback(
    (nextNodes: Node[], nextEdges: Edge[]) => {
      if (!graphSpec) return;
      const updated = flowToGraphSpec(
        graphSpec,
        nextNodes as Array<{
          id: string;
          position: { x: number; y: number };
          data: { graphNode: GraphNode };
        }>,
        nextEdges,
      );
      setGraphSpec(updated);
      const result = validateGraphSpec(updated);
      setValidationErrors(result.errors);
    },
    [graphSpec, setGraphSpec, setValidationErrors],
  );

  const onConnect = useCallback(
    (connection: Connection) => {
      if (readOnly || !connection.source || !connection.target) return;
      const sourceNode = nodes.find((n) => n.id === connection.source);
      const targetNode = nodes.find((n) => n.id === connection.target);
      if (!sourceNode || !targetNode) return;

      const sourceGraphNode = (sourceNode.data as { graphNode: GraphNode })
        .graphNode;
      const targetGraphNode = (targetNode.data as { graphNode: GraphNode })
        .graphNode;
      const check = checkConnection(
        sourceGraphNode,
        connection.sourceHandle,
        targetGraphNode,
      );
      if (!check.valid) return;

      const edgeId = generateEdgeId(
        connection.source,
        connection.target,
        connection.sourceHandle,
      );
      const nextEdges = addEdge(
        { ...connection, id: edgeId, type: "smoothstep" },
        edges,
      );
      setEdges(nextEdges);
      syncToStore(nodes, nextEdges);
    },
    [readOnly, nodes, edges, setEdges, syncToStore],
  );

  const addNodeAt = useCallback(
    (type: NodeTypeValue, position?: { x: number; y: number }) => {
      if (readOnly || !graphSpec) return;
      if (type === NodeType.TRIGGER) {
        const hasTrigger = graphSpec.nodes.some(
          (n) => n.type === NodeType.TRIGGER,
        );
        if (hasTrigger) return;
      }
      const pos =
        position ??
        screenToFlowPosition({
          x: window.innerWidth / 2 - 100,
          y: window.innerHeight / 2,
        });
      const newNode = createDefaultNode(type, pos, nodes.length);
      const flowNode = {
        id: newNode.id,
        type: newNode.type,
        position: newNode.position,
        data: { graphNode: newNode },
      };
      const nextNodes = [...nodes, flowNode];
      setNodes(nextNodes);
      syncToStore(nextNodes, edges);
      setSelectedNodeId(newNode.id);
    },
    [
      readOnly,
      graphSpec,
      nodes,
      edges,
      screenToFlowPosition,
      setNodes,
      syncToStore,
      setSelectedNodeId,
    ],
  );

  const onDrop = useCallback(
    (event: React.DragEvent) => {
      event.preventDefault();
      const type = event.dataTransfer.getData(
        "application/aios-node-type",
      ) as NodeTypeValue;
      if (!type) return;
      const position = screenToFlowPosition({
        x: event.clientX,
        y: event.clientY,
      });
      addNodeAt(type, position);
    },
    [addNodeAt, screenToFlowPosition],
  );

  const onDragOver = useCallback((event: React.DragEvent) => {
    event.preventDefault();
    event.dataTransfer.dropEffect = "move";
  }, []);

  const onNodeDragStop = useCallback(() => {
    syncToStore(nodes, edges);
  }, [nodes, edges, syncToStore]);

  const handleNodesChange = useCallback(
    (changes: NodeChange<CanvasNode>[]) => {
      onNodesChange(changes);
      if (readOnly) return;
      if (!changes.some((change) => change.type === "remove")) return;

      const nextNodes = applyNodeChanges(changes, nodes);
      const remainingNodeIds = new Set(nextNodes.map((node) => node.id));
      const nextEdges = edges.filter(
        (edge) =>
          remainingNodeIds.has(edge.source) &&
          remainingNodeIds.has(edge.target),
      );
      setEdges(nextEdges);
      syncToStore(nextNodes, nextEdges);
    },
      [readOnly, edges, nodes, onNodesChange, setEdges, syncToStore],
    );

  const handleEdgesChange = useCallback(
    (changes: EdgeChange<CanvasEdge>[]) => {
      onEdgesChange(changes);
      if (readOnly) return;
      if (!changes.some((change) => change.type === "remove")) return;
      syncToStore(nodes, applyEdgeChanges(changes, edges));
    },
    [readOnly, edges, nodes, onEdgesChange, syncToStore],
  );

  const onSelectionChange = useCallback(
    ({ nodes: selected }: { nodes: Node[] }) => {
      setSelectedNodeId(selected[0]?.id ?? null);
    },
    [setSelectedNodeId],
  );

  useEffect(() => {
    if (!pendingNodeType) return;
    addNodeAt(pendingNodeType);
    clearPendingNode();
  }, [pendingNodeType, addNodeAt, clearPendingNode]);

  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if (readOnly) return;
      const target = e.target as HTMLElement;
      if (target.tagName === "INPUT" || target.tagName === "TEXTAREA") return;
      const type = KEYBOARD_NODE_MAP[e.key];
      if (type) {
        e.preventDefault();
        addNodeAt(type);
      }
    };
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, [addNodeAt, readOnly]);

  const displayNodes = useMemo(
    () =>
      nodes.map((n) => {
        const graphNode = (n.data as { graphNode: GraphNode }).graphNode;
        return {
          ...n,
          selected: n.id === selectedNodeId,
          data: {
            ...n.data,
            invalid: isNodeInvalid(validationErrors, graphNode),
            status: nodeStatuses?.[n.id],
          },
        };
      }),
    [nodes, selectedNodeId, validationErrors, nodeStatuses],
  );

  const isValidConnection = useCallback(
    (connection: Edge | Connection) => {
      const sourceNode = nodes.find((n) => n.id === connection.source);
      const targetNode = nodes.find((n) => n.id === connection.target);
      if (!sourceNode || !targetNode) return false;
      const sourceGraphNode = (sourceNode.data as { graphNode: GraphNode })
        .graphNode;
      const targetGraphNode = (targetNode.data as { graphNode: GraphNode })
        .graphNode;
      return checkConnection(
        sourceGraphNode,
        connection.sourceHandle,
        targetGraphNode,
      ).valid;
    },
    [nodes],
  );

  return (
    <div className="h-full w-full" onDrop={onDrop} onDragOver={onDragOver}>
      <ReactFlow
        nodes={displayNodes}
        edges={edges}
        onNodesChange={handleNodesChange}
        onEdgesChange={handleEdgesChange}
        onConnect={onConnect}
        onNodeDragStop={onNodeDragStop}
        onSelectionChange={onSelectionChange}
        nodeTypes={workflowNodeTypes}
        isValidConnection={isValidConnection}
        nodesDraggable={!readOnly}
        nodesConnectable={!readOnly}
        elementsSelectable
        deleteKeyCode={readOnly ? null : "Backspace"}
        fitView
        colorMode={resolvedTheme === "light" ? "light" : "dark"}
        proOptions={{ hideAttribution: true }}
        aria-label="Workflow canvas"
      >
        <Background gap={16} />
        <Controls showInteractive={!readOnly} />
        <MiniMap pannable zoomable />
      </ReactFlow>
    </div>
  );
}

export function WorkflowCanvas(props: {
  readOnly?: boolean;
  nodeStatuses?: Record<string, string>;
}) {
  return (
    <ReactFlowProvider>
      <CanvasInner {...props} />
    </ReactFlowProvider>
  );
}

export function focusNodeById(nodeId: string) {
  useCanvasStore.getState().setSelectedNodeId(nodeId);
}

export { NODE_REGISTRY };
