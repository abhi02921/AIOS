"use client";

import { useQuery } from "@tanstack/react-query";
import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import { ExternalLink, StopCircle } from "lucide-react";
import { PHOENIX_URL } from "@/lib/config";
import { api } from "@/lib/api/endpoints";
import {
  RunEventStore,
  type WsRunEventEnvelope,
} from "@/lib/realtime/event-store";
import { RunSocketSubscription } from "@/lib/realtime/run-socket";
import { PageHeader } from "@/components/layout/app-shell";
import { StatusPill } from "@/components/common/status-pill";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  Skeleton,
} from "@/components/ui/card";
import { WorkflowCanvas } from "@/components/workflow/workflow-canvas";
import { useCanvasStore } from "@/stores/canvas-store";
import { useToast } from "@/components/ui/toast";
import { formatApiError } from "@/lib/api/client";

function formatDuration(ms?: number | null) {
  if (!ms) return "—";
  const s = Math.floor(ms / 1000);
  const m = Math.floor(s / 60);
  return m > 0 ? `${m}m ${s % 60}s` : `${s}s`;
}

function formatCost(usd?: number) {
  if (usd === undefined || usd === null) return "—";
  return `$${usd.toFixed(4)}`;
}

export function RunMonitor({ runId }: { runId: string }) {
  const { toast } = useToast();
  const setWorkflow = useCanvasStore((s) => s.setWorkflow);
  const reset = useCanvasStore((s) => s.reset);
  const eventStoreRef = useRef(new RunEventStore(runId));
  const [liveEvents, setLiveEvents] = useState<WsRunEventEnvelope[]>([]);
  const [selectedStepId, setSelectedStepId] = useState<string | null>(null);

  const { data: run, refetch: refetchRun } = useQuery({
    queryKey: ["run", runId],
    queryFn: () => api.runs.get(runId),
    refetchInterval: (q) =>
      ["running", "queued", "awaiting_approval"].includes(
        q.state.data?.status ?? "",
      )
        ? 5000
        : false,
  });

  const { data: steps, refetch: refetchSteps } = useQuery({
    queryKey: ["run", runId, "steps"],
    queryFn: () => api.runs.steps(runId, { limit: 100 }),
    refetchInterval: run?.status === "running" ? 5000 : false,
  });

  const { data: workflowVersion } = useQuery({
    queryKey: ["run", runId, "graph", run?.workflowId, run?.workflowVersionId],
    queryFn: async () => {
      if (!run?.workflowId) return null;
      const versions = await api.workflows.listVersions(run.workflowId);
      const match = versions.items.find((v) => v.id === run.workflowVersionId);
      if (match) {
        return api.workflows.getVersion(run.workflowId, match.versionNumber);
      }
      if (versions.items[0]) {
        return api.workflows.getVersion(
          run.workflowId,
          versions.items[0].versionNumber,
        );
      }
      return null;
    },
    enabled: Boolean(run?.workflowId),
  });

  useEffect(() => {
    if (workflowVersion?.graphSpec && run?.workflowId) {
      setWorkflow(
        run.workflowId,
        workflowVersion.graphSpec,
        workflowVersion.versionNumber,
      );
    }
    return () => reset();
  }, [workflowVersion, run?.workflowId, setWorkflow, reset]);

  useEffect(() => {
    const store = eventStoreRef.current;
    const sub = new RunSocketSubscription(runId, {
      onEvent: (event) => {
        const result = store.ingest(event);
        if (result === "gap") {
          void Promise.all([refetchRun(), refetchSteps()]).then(() => {
            store.reset();
            setLiveEvents([]);
          });
          return;
        }
        if (result === "accepted") {
          setLiveEvents(store.getEvents());
        }
      },
      onDisconnect: () => {
        void Promise.all([refetchRun(), refetchSteps()]).then(() => {
          store.reset();
          setLiveEvents([]);
        });
      },
      onConnect: () => {
        void refetchRun();
        void refetchSteps();
      },
    });
    sub.connect();
    return () => sub.disconnect();
  }, [runId, refetchRun, refetchSteps]);

  const nodeStatuses = useMemo(() => {
    const map: Record<string, string> = {};
    for (const step of steps?.items ?? []) {
      map[step.nodeId] = step.status;
    }
    for (const event of liveEvents) {
      if (event.type === "step.started") {
        const nodeId = event.data.nodeId as string;
        if (nodeId) map[nodeId] = "running";
      }
      if (event.type === "step.finished") {
        const nodeId = event.data.nodeId as string;
        const status = event.data.status as string;
        if (nodeId) map[nodeId] = status ?? "succeeded";
      }
    }
    return map;
  }, [steps?.items, liveEvents]);

  const selectedStep = steps?.items.find((s) => s.id === selectedStepId);

  const handleCancel = async () => {
    try {
      await api.runs.cancel(runId);
      toast({ title: "Run canceled" });
      void refetchRun();
    } catch (err) {
      toast({
        title: "Cancel failed",
        description: formatApiError(err),
        variant: "error",
      });
    }
  };

  if (!run) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-8 w-64" />
        <Skeleton className="h-96 w-full" />
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <PageHeader
        title={`Run ${run.id.slice(0, 8)}…`}
        description={run.workflowName ?? run.workflowId}
        actions={
          <>
            {run.traceId ? (
              <a
                href={`${PHOENIX_URL}/redirects/traces/${encodeURIComponent(
                  run.traceId.replaceAll("-", ""),
                )}`}
                target="_blank"
                rel="noopener noreferrer"
                className="accent-link inline-flex items-center gap-1 text-sm"
              >
                Open trace <ExternalLink className="h-3 w-3" />
              </a>
            ) : null}
            {["running", "queued", "awaiting_approval"].includes(run.status) ? (
              <Button
                variant="destructive"
                size="sm"
                onClick={() => void handleCancel()}
              >
                <StopCircle className="h-4 w-4" /> Cancel
              </Button>
            ) : null}
          </>
        }
      />

      <div
        className="flex flex-wrap items-center gap-3 rounded-2xl border border-zinc-200 bg-white px-4 py-3 dark:border-zinc-800 dark:bg-zinc-900"
        role="status"
        aria-live="polite"
      >
        <StatusPill status={run.status} />
        <span className="text-sm text-zinc-500">
          {formatCost(run.totalCostUsd)} · {run.totalTokens.toLocaleString()}{" "}
          tokens · {formatDuration(run.durationMs)}
        </span>
        {run.status === "awaiting_approval" ? (
          <Link
            href="/approvals"
            className="text-sm font-medium text-amber-600 hover:underline"
          >
            View pending approvals →
          </Link>
        ) : null}
      </div>

      <div className="grid gap-4 lg:grid-cols-[1fr_360px]">
        <div className="h-[420px] overflow-hidden rounded-2xl border border-zinc-200 dark:border-zinc-800">
          <WorkflowCanvas readOnly nodeStatuses={nodeStatuses} />
        </div>

        <Card>
          <CardHeader>
            <CardTitle>Timeline</CardTitle>
          </CardHeader>
          <CardContent className="max-h-[380px] space-y-2 overflow-y-auto">
            {(steps?.items ?? []).length === 0 ? (
              <p className="text-sm text-zinc-500">Waiting for steps…</p>
            ) : (
              steps?.items.map((step) => (
                <button
                  key={step.id}
                  type="button"
                  onClick={() => setSelectedStepId(step.id)}
                  className="flex w-full items-center justify-between rounded-xl border border-zinc-100 px-3 py-2 text-left hover:bg-zinc-50 dark:border-zinc-800 dark:hover:bg-zinc-800/50"
                >
                  <div>
                    <p className="text-sm font-medium">
                      {step.name || step.nodeId}
                    </p>
                    <p className="text-xs text-zinc-500">{step.nodeType}</p>
                  </div>
                  <div className="text-right">
                    <StatusPill status={step.status} />
                    <p className="mt-1 font-mono text-xs text-zinc-400">
                      {formatCost(step.costUsd)} · {step.latencyMs ?? "—"}ms
                    </p>
                  </div>
                </button>
              ))
            )}
          </CardContent>
        </Card>
      </div>

      {selectedStep ? (
        <Card>
          <CardHeader>
            <CardTitle>
              Step detail: {selectedStep.name || selectedStep.nodeId}
            </CardTitle>
          </CardHeader>
          <CardContent className="grid gap-4 md:grid-cols-2">
            <div>
              <h4 className="mb-1 text-xs font-semibold uppercase text-zinc-500">
                Input
              </h4>
              <pre className="max-h-40 overflow-auto rounded-xl bg-zinc-100 p-3 font-mono text-xs dark:bg-zinc-800">
                {JSON.stringify(selectedStep.input ?? {}, null, 2)}
              </pre>
            </div>
            <div>
              <h4 className="mb-1 text-xs font-semibold uppercase text-zinc-500">
                Output
              </h4>
              <pre className="max-h-40 overflow-auto rounded-xl bg-zinc-100 p-3 font-mono text-xs dark:bg-zinc-800">
                {JSON.stringify(selectedStep.output ?? {}, null, 2)}
              </pre>
            </div>
            {selectedStep.error ? (
              <div className="md:col-span-2">
                <h4 className="mb-1 text-xs font-semibold uppercase text-rose-500">
                  Error
                </h4>
                <pre className="rounded-xl bg-rose-50 p-3 font-mono text-xs text-rose-800 dark:bg-rose-950 dark:text-rose-200">
                  {JSON.stringify(selectedStep.error, null, 2)}
                </pre>
              </div>
            ) : null}
          </CardContent>
        </Card>
      ) : null}

      {run.logicalState ? (
        <Card>
          <CardHeader>
            <CardTitle>Logical state</CardTitle>
          </CardHeader>
          <CardContent>
            <pre className="max-h-60 overflow-auto rounded-xl bg-zinc-100 p-3 font-mono text-xs dark:bg-zinc-800">
              {JSON.stringify(run.logicalState, null, 2)}
            </pre>
          </CardContent>
        </Card>
      ) : null}
    </div>
  );
}
