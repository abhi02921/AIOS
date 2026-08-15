"use client";

import type { JsonObject } from "@aios/shared";
import { useMutation, useQuery } from "@tanstack/react-query";
import { useParams } from "next/navigation";
import { useState } from "react";
import { SchemaForm } from "@/components/forms/schema-form";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { ErrorState, Skeleton } from "@/components/ui/card";
import { StatusPill } from "@/components/common/status-pill";
import { EntityAvatar } from "@/components/common/entity-avatar";
import { api } from "@/lib/api/endpoints";
import { formatApiError } from "@/lib/api/client";
import { useToast } from "@/components/ui/toast";

export default function ConsumerTriggerPage() {
  const params = useParams<{ workflowId: string }>();
  const { toast } = useToast();
  const [inputs, setInputs] = useState<JsonObject>({});
  const [runId, setRunId] = useState<string | null>(null);

  const {
    data: schema,
    isLoading,
    error,
    refetch,
  } = useQuery({
    queryKey: ["trigger-schema", params.workflowId],
    queryFn: () => api.workflows.triggerSchema(params.workflowId),
  });

  const triggerMutation = useMutation({
    mutationFn: () => api.runs.triggerPublic(params.workflowId, inputs),
    onSuccess: (run) => {
      toast({ title: "Run started", variant: "success" });
      setRunId(run.id);
    },
    onError: (err) =>
      toast({
        title: "Trigger failed",
        description: formatApiError(err),
        variant: "error",
      }),
  });

  const { data: run } = useQuery({
    queryKey: ["public-run", runId],
    queryFn: () => api.runs.get(runId!),
    enabled: Boolean(runId),
    refetchInterval: (query) =>
      ["queued", "running", "awaiting_approval"].includes(
        query.state.data?.status ?? "",
      )
        ? 2_000
        : false,
  });

  if (error) {
    return (
      <div className="flex min-h-screen items-center justify-center p-6">
        <ErrorState
          message={formatApiError(error)}
          onRetry={() => void refetch()}
        />
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-background">
      <header className="border-b border-border bg-surface/70 px-6 py-4 backdrop-blur-md">
        <div className="mx-auto flex max-w-lg items-center gap-3">
          <span className="font-mono text-xl font-bold text-accent">
            AIOS
          </span>
          <span className="text-sm text-zinc-500">Workflow trigger</span>
        </div>
      </header>

      <main className="mx-auto max-w-lg p-6">
        {isLoading || !schema ? (
          <Skeleton className="h-64 w-full" />
        ) : (
          <Card>
            <CardContent className="space-y-6 pt-6">
              <div className="flex items-center gap-3">
                <EntityAvatar
                  id={schema.workflowId}
                  type="workflow"
                  size="md"
                />
                <div>
                  <h1 className="text-xl font-bold">{schema.name}</h1>
                  <p className="text-sm text-zinc-500">
                    {schema.description ?? "Submit inputs to start a run"}
                  </p>
                </div>
              </div>

              <form
                className="space-y-4"
                onSubmit={(event) => {
                  event.preventDefault();
                  triggerMutation.mutate();
                }}
              >
                <SchemaForm
                  schema={schema.inputSchema}
                  value={inputs as Record<string, unknown>}
                  onChange={(v) => setInputs(v as JsonObject)}
                />

                <Button
                  type="submit"
                  className="w-full"
                  disabled={triggerMutation.isPending}
                >
                  {triggerMutation.isPending ? "Starting…" : "Run workflow"}
                </Button>
              </form>

              {run ? (
                <div
                  className="space-y-3 rounded-xl border border-zinc-200 p-3 dark:border-zinc-700"
                  aria-live="polite"
                >
                  <div className="flex items-center gap-2 text-sm">
                    <StatusPill status={run.status} />
                    <span className="font-mono text-zinc-500">{run.id}</span>
                  </div>
                  {run.status === "awaiting_approval" ? (
                    <p className="text-sm text-amber-700 dark:text-amber-300">
                      This run is waiting for a reviewer.
                    </p>
                  ) : null}
                  {run.status === "completed" && run.logicalState ? (
                    <div>
                      <h2 className="mb-1 text-sm font-semibold">Result</h2>
                      <pre className="max-h-72 overflow-auto rounded-lg bg-zinc-100 p-3 text-xs dark:bg-zinc-800">
                        {JSON.stringify(run.logicalState.nodes, null, 2)}
                      </pre>
                    </div>
                  ) : null}
                  {run.error ? (
                    <p role="alert" className="text-sm text-rose-600">
                      {JSON.stringify(run.error)}
                    </p>
                  ) : null}
                </div>
              ) : triggerMutation.data ? (
                <div className="flex items-center gap-2 text-sm">
                  <StatusPill status={triggerMutation.data.status} />
                  <span className="font-mono text-zinc-500">
                    {triggerMutation.data.id}
                  </span>
                </div>
              ) : null}
            </CardContent>
          </Card>
        )}
      </main>
    </div>
  );
}
