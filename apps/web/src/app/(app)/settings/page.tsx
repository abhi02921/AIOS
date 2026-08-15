"use client";

import { useQuery } from "@tanstack/react-query";
import { PageHeader } from "@/components/layout/app-shell";
import { Card, CardContent, ErrorState, Skeleton } from "@/components/ui/card";
import { api } from "@/lib/api/endpoints";
import { formatApiError } from "@/lib/api/client";

export default function SettingsPage() {
  const { data: workspace, isLoading: wsLoading } = useQuery({
    queryKey: ["workspace"],
    queryFn: () => api.workspace.current(),
  });

  const {
    data: providers,
    isLoading,
    error,
    refetch,
  } = useQuery({
    queryKey: ["providers"],
    queryFn: () => api.providers.list(),
  });

  if (error) {
    return (
      <ErrorState
        message={formatApiError(error)}
        onRetry={() => void refetch()}
      />
    );
  }

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <PageHeader
        title="Settings"
        description="Providers and workspace configuration"
      />

      <Card>
        <CardContent className="pt-5">
          <h3 className="mb-2 font-semibold">Workspace</h3>
          {wsLoading ? (
            <Skeleton className="h-6 w-48" />
          ) : (
            <p className="text-sm">
              {workspace?.name}{" "}
              <span className="font-mono text-zinc-400">({workspace?.id})</span>
            </p>
          )}
          <p className="mt-2 text-xs text-zinc-500">
            Provider API keys are injected server-side. No secrets are stored in
            the browser.
          </p>
        </CardContent>
      </Card>

      <Card>
        <CardContent className="pt-5">
          <h3 className="mb-4 font-semibold">Model providers</h3>
          {isLoading ? (
            <Skeleton className="h-24 w-full" />
          ) : (
            <ul className="space-y-4">
              {providers?.items.map((p) => (
                <li
                  key={p.id}
                  className="flex items-start justify-between rounded-xl border border-zinc-200 p-4 dark:border-zinc-700"
                >
                  <div>
                    <p className="font-medium">{p.name}</p>
                    <p className="text-xs text-zinc-500">
                      {p.models
                        .map((m) => m.label ?? m.name ?? m.id)
                        .join(", ")}
                    </p>
                  </div>
                  <span
                    className={
                      p.configured
                        ? "text-xs text-emerald-600"
                        : "text-xs text-zinc-400"
                    }
                  >
                    {p.configured ? "Configured" : "Use fake/Ollama locally"}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardContent className="pt-5 text-sm text-zinc-500">
          <p>AIOS MVP — local-first AI Agent Operating System</p>
          <p className="mt-1">
            Observability via OpenTelemetry → Arize Phoenix
          </p>
        </CardContent>
      </Card>
    </div>
  );
}
