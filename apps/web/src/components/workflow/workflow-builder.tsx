"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { Download, Play, Save, Upload, CheckCircle2 } from "lucide-react";
import { validateGraphSpec, type GraphSpec } from "@aios/shared";
import { PageHeader } from "@/components/layout/app-shell";
import { Button } from "@/components/ui/button";
import { useToast } from "@/components/ui/toast";
import { NodePalette } from "@/components/workflow/node-palette";
import { NodeConfigPanel } from "@/components/workflow/node-config-panel";
import { ValidationConsole } from "@/components/workflow/validation-console";
import { WorkflowCanvas } from "@/components/workflow/workflow-canvas";
import { WorkflowCopilot } from "@/components/workflow/workflow-copilot";
import { api } from "@/lib/api/endpoints";
import { formatApiError } from "@/lib/api/client";
import { createEmptyGraph } from "@/lib/graph/defaults";
import { useCanvasStore } from "@/stores/canvas-store";
import type { NodeType as NodeTypeValue } from "@aios/shared";

export function WorkflowBuilder({ workflowId }: { workflowId: string }) {
  const router = useRouter();
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const graphSpec = useCanvasStore((s) => s.graphSpec);
  const selectedNodeId = useCanvasStore((s) => s.selectedNodeId);
  const validationErrors = useCanvasStore((s) => s.validationErrors);
  const isDirty = useCanvasStore((s) => s.isDirty);
  const baseVersionNumber = useCanvasStore((s) => s.baseVersionNumber);
  const setWorkflow = useCanvasStore((s) => s.setWorkflow);
  const setValidationErrors = useCanvasStore((s) => s.setValidationErrors);
  const setSelectedNodeId = useCanvasStore((s) => s.setSelectedNodeId);
  const setIsSaving = useCanvasStore((s) => s.setIsSaving);
  const setGraphSpec = useCanvasStore((s) => s.setGraphSpec);
  const reset = useCanvasStore((s) => s.reset);
  const [rightPanel, setRightPanel] = useState<"copilot" | "properties">(
    "copilot",
  );

  const {
    data: workflow,
    isLoading,
    error,
  } = useQuery({
    queryKey: ["workflow", workflowId],
    queryFn: () => api.workflows.get(workflowId),
  });

  const { data: versions } = useQuery({
    queryKey: ["workflow", workflowId, "versions"],
    queryFn: () => api.workflows.listVersions(workflowId),
    enabled: Boolean(workflow),
  });

  useEffect(() => {
    if (!workflow) return;
    const load = async () => {
      try {
        const versionList = versions?.items ?? [];
        if (versionList.length > 0) {
          const latest = versionList[0]!;
          const detail = await api.workflows.getVersion(
            workflowId,
            latest.versionNumber,
          );
          setWorkflow(workflowId, detail.graphSpec, latest.versionNumber);
          const result = validateGraphSpec(detail.graphSpec);
          setValidationErrors(result.errors);
        } else {
          const empty = createEmptyGraph(workflow.name);
          setWorkflow(workflowId, empty, 0);
        }
      } catch {
        const empty = createEmptyGraph(workflow.name);
        setWorkflow(workflowId, empty, 0);
      }
    };
    void load();
    return () => reset();
  }, [workflow, versions, workflowId, setWorkflow, setValidationErrors, reset]);

  const selectedNode = graphSpec?.nodes.find((n) => n.id === selectedNodeId);

  useEffect(() => {
    if (selectedNodeId) {
      setRightPanel("properties");
    }
  }, [selectedNodeId]);

  const saveMutation = useMutation({
    mutationFn: async () => {
      if (!graphSpec) throw new Error("No graph to save");
      setIsSaving(true);
      return api.workflows.createVersion(
        workflowId,
        graphSpec,
        baseVersionNumber,
      );
    },
    onSuccess: (version) => {
      setWorkflow(workflowId, version.graphSpec, version.versionNumber);
      toast({
        title: "Saved",
        description: `Version ${version.versionNumber} created`,
        variant: "success",
      });
      void queryClient.invalidateQueries({
        queryKey: ["workflow", workflowId],
      });
    },
    onError: (err) => {
      toast({
        title: "Save failed",
        description: formatApiError(err),
        variant: "error",
      });
    },
    onSettled: () => setIsSaving(false),
  });

  const validateMutation = useMutation({
    mutationFn: async () => {
      if (!graphSpec) throw new Error("No graph");
      return api.workflows.validate(workflowId, graphSpec);
    },
    onSuccess: (result) => {
      setValidationErrors(result.errors ?? []);
      toast({
        title: result.valid ? "Validation passed" : "Validation failed",
        variant: result.valid ? "success" : "error",
      });
    },
  });

  const runMutation = useMutation({
    mutationFn: async () => {
      if (!graphSpec) throw new Error("No graph");
      const validation = await api.workflows.validate(workflowId, graphSpec);
      setValidationErrors(validation.errors ?? []);
      if (!validation.valid) {
        throw new Error("Fix workflow validation errors before running.");
      }

      if (isDirty || baseVersionNumber === 0) {
        return api.workflows.createVersion(
          workflowId,
          graphSpec,
          baseVersionNumber,
        );
      }
      return null;
    },
    onSuccess: (version) => {
      if (version) {
        setWorkflow(workflowId, version.graphSpec, version.versionNumber);
        void queryClient.invalidateQueries({
          queryKey: ["workflow", workflowId],
        });
      }
      router.push(`/run/${workflowId}`);
    },
    onError: (err) => {
      toast({
        title: "Run failed",
        description: formatApiError(err),
        variant: "error",
      });
    },
  });

  const handleExport = useCallback(() => {
    if (!graphSpec) return;
    const blob = new Blob([JSON.stringify(graphSpec, null, 2)], {
      type: "application/json",
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${workflow?.name ?? "workflow"}.json`;
    a.click();
    URL.revokeObjectURL(url);
  }, [graphSpec, workflow?.name]);

  const handleImport = useCallback(() => {
    const input = document.createElement("input");
    input.type = "file";
    input.accept = "application/json,.json";
    input.onchange = async () => {
      const file = input.files?.[0];
      if (!file) return;
      try {
        const text = await file.text();
        const spec = JSON.parse(text) as GraphSpec;
        const result = validateGraphSpec(spec);
        setValidationErrors(result.errors);
        if (graphSpec) {
          useCanvasStore.getState().setGraphSpec(spec);
        }
        toast({
          title: "Imported graph",
          variant: result.valid ? "success" : "error",
        });
      } catch (err) {
        toast({
          title: "Import failed",
          description: formatApiError(err),
          variant: "error",
        });
      }
    };
    input.click();
  }, [graphSpec, setValidationErrors, toast]);

  const handlePaletteAdd = useCallback((type: NodeTypeValue) => {
    useCanvasStore.getState().requestAddNode(type);
  }, []);

  const handleDragStart = useCallback(
    (type: NodeTypeValue, event: React.DragEvent) => {
      event.dataTransfer.setData("application/aios-node-type", type);
      event.dataTransfer.effectAllowed = "move";
    },
    [],
  );

  if (isLoading) {
    return <div className="animate-pulse rounded-2xl bg-zinc-200 h-96" />;
  }

  if (error || !workflow) {
    return <p role="alert">Failed to load workflow</p>;
  }

  return (
    <div className="flex h-[calc(100vh-7rem)] flex-col gap-4">
      <PageHeader
        title={workflow.name}
        description={workflow.description ?? "Visual workflow builder"}
        actions={
          <>
            <Button variant="secondary" size="sm" onClick={handleImport}>
              <Upload className="h-4 w-4" /> Import
            </Button>
            <Button variant="secondary" size="sm" onClick={handleExport}>
              <Download className="h-4 w-4" /> Export
            </Button>
            <Button
              variant="secondary"
              size="sm"
              onClick={() => validateMutation.mutate()}
              disabled={validateMutation.isPending}
            >
              <CheckCircle2 className="h-4 w-4" /> Validate
            </Button>
            <Button
              variant="secondary"
              size="sm"
              onClick={() => saveMutation.mutate()}
              disabled={
                (!isDirty && baseVersionNumber > 0) || saveMutation.isPending
              }
            >
              <Save className="h-4 w-4" /> Save
            </Button>
            <Button
              size="sm"
              onClick={() => runMutation.mutate()}
              disabled={runMutation.isPending || validationErrors.length > 0}
            >
              <Play className="h-4 w-4" /> Run
            </Button>
          </>
        }
      />

      <div className="grid min-h-0 flex-1 grid-cols-1 gap-4 lg:grid-cols-[220px_1fr_300px]">
        <aside className="hidden rounded-2xl border border-zinc-200 bg-white p-3 dark:border-zinc-800 dark:bg-zinc-900 lg:block">
          <NodePalette
            onAddNode={handlePaletteAdd}
            onDragStart={handleDragStart}
          />
        </aside>

        <div className="flex min-h-0 flex-col gap-2">
          <div className="min-h-0 flex-1 overflow-hidden rounded-2xl border border-zinc-200 bg-white dark:border-zinc-800 dark:bg-zinc-900">
            <WorkflowCanvas />
          </div>
          <ValidationConsole
            errors={validationErrors}
            onFocusNode={setSelectedNodeId}
          />
        </div>

        <aside className="flex min-h-0 flex-col overflow-hidden rounded-2xl border border-zinc-200 bg-white dark:border-zinc-800 dark:bg-zinc-900">
          <div className="flex gap-1 border-b border-zinc-200 p-2 dark:border-zinc-800">
            <Button
              type="button"
              size="sm"
              variant={rightPanel === "copilot" ? "default" : "ghost"}
              onClick={() => setRightPanel("copilot")}
            >
              Copilot
            </Button>
            <Button
              type="button"
              size="sm"
              variant={rightPanel === "properties" ? "default" : "ghost"}
              onClick={() => setRightPanel("properties")}
            >
              Properties
            </Button>
          </div>
          <div className="min-h-0 flex-1 overflow-hidden">
            {rightPanel === "copilot" ? (
              <WorkflowCopilot
                graphSpec={graphSpec}
                onApplyDraft={(draft) => {
                  setGraphSpec({
                    ...draft.graphSpec,
                    meta: {
                      ...draft.graphSpec.meta,
                      name: draft.name,
                      ...(draft.description
                        ? { description: draft.description }
                        : {}),
                    },
                  });
                  const result = validateGraphSpec(draft.graphSpec);
                  setValidationErrors(result.errors);
                }}
              />
            ) : selectedNode ? (
              <div className="h-full overflow-auto">
                <NodeConfigPanel node={selectedNode} />
              </div>
            ) : (
              <div className="flex h-full items-center justify-center p-6 text-center text-sm text-zinc-500">
                Select a node to configure
              </div>
            )}
          </div>
        </aside>
      </div>
    </div>
  );
}
