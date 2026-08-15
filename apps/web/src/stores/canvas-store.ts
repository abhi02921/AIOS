import { create } from "zustand";
import type { ProblemFieldError } from "@aios/shared";
import type { GraphSpec, NodeType as NodeTypeValue } from "@aios/shared";

interface CanvasState {
  workflowId: string | null;
  graphSpec: GraphSpec | null;
  baseVersionNumber: number;
  selectedNodeId: string | null;
  pendingNodeType: NodeTypeValue | null;
  validationErrors: ProblemFieldError[];
  isDirty: boolean;
  isValidating: boolean;
  isSaving: boolean;
  setWorkflow: (id: string, spec: GraphSpec, versionNumber: number) => void;
  setGraphSpec: (spec: GraphSpec) => void;
  setSelectedNodeId: (id: string | null) => void;
  setValidationErrors: (errors: ProblemFieldError[]) => void;
  setIsDirty: (dirty: boolean) => void;
  setIsValidating: (v: boolean) => void;
  setIsSaving: (s: boolean) => void;
  requestAddNode: (type: NodeTypeValue) => void;
  clearPendingNode: () => void;
  updateNode: (
    nodeId: string,
    updater: (node: GraphSpec["nodes"][0]) => GraphSpec["nodes"][0],
  ) => void;
  reset: () => void;
}

export const useCanvasStore = create<CanvasState>((set, get) => ({
  workflowId: null,
  graphSpec: null,
  baseVersionNumber: 0,
  selectedNodeId: null,
  pendingNodeType: null,
  validationErrors: [],
  isDirty: false,
  isValidating: false,
  isSaving: false,
  setWorkflow: (id, spec, versionNumber) =>
    set({
      workflowId: id,
      graphSpec: spec,
      baseVersionNumber: versionNumber,
      isDirty: false,
      validationErrors: [],
      selectedNodeId: null,
    }),
  setGraphSpec: (spec) => set({ graphSpec: spec, isDirty: true }),
  setSelectedNodeId: (id) => set({ selectedNodeId: id }),
  setValidationErrors: (errors) => set({ validationErrors: errors }),
  setIsDirty: (dirty) => set({ isDirty: dirty }),
  setIsValidating: (v) => set({ isValidating: v }),
  setIsSaving: (s) => set({ isSaving: s }),
  requestAddNode: (type) => set({ pendingNodeType: type }),
  clearPendingNode: () => set({ pendingNodeType: null }),
  updateNode: (nodeId, updater) => {
    const { graphSpec } = get();
    if (!graphSpec) return;
    set({
      graphSpec: {
        ...graphSpec,
        nodes: graphSpec.nodes.map((n) => (n.id === nodeId ? updater(n) : n)),
      },
      isDirty: true,
    });
  },
  reset: () =>
    set({
      workflowId: null,
      graphSpec: null,
      baseVersionNumber: 0,
      selectedNodeId: null,
      pendingNodeType: null,
      validationErrors: [],
      isDirty: false,
      isValidating: false,
      isSaving: false,
    }),
}));
