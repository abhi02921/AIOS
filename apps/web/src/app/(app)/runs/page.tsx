"use client";

import { useQuery } from "@tanstack/react-query";
import Link from "next/link";
import { useState } from "react";
import { PageHeader } from "@/components/layout/app-shell";
import { StatusPill } from "@/components/common/status-pill";
import { Label, Select } from "@/components/ui/label";
import { ErrorState, Skeleton } from "@/components/ui/card";
import { api } from "@/lib/api/endpoints";
import { formatApiError } from "@/lib/api/client";
import { RunStatus } from "@aios/shared";

export default function RunsPage() {
  const [status, setStatus] = useState("");

  const { data, isLoading, error, refetch } = useQuery({
    queryKey: ["runs", status],
    queryFn: () => api.runs.list({ limit: 50, status: status || undefined }),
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
    <div>
      <PageHeader title="Runs" description="Execution history and monitoring" />

      <div className="mb-4 max-w-xs">
        <Label htmlFor="status-filter">Filter by status</Label>
        <Select
          id="status-filter"
          value={status}
          onChange={(e) => setStatus(e.target.value)}
        >
          <option value="">All</option>
          {Object.values(RunStatus).map((s) => (
            <option key={s} value={s}>
              {s}
            </option>
          ))}
        </Select>
      </div>

      <div className="overflow-x-auto rounded-2xl border border-zinc-200 dark:border-zinc-800">
        <table className="w-full min-w-[640px] text-left text-sm">
          <thead className="sticky top-0 bg-zinc-50 text-xs uppercase text-zinc-500 dark:bg-zinc-900">
            <tr>
              <th className="px-4 py-3">Run ID</th>
              <th className="px-4 py-3">Status</th>
              <th className="px-4 py-3">Tokens</th>
              <th className="px-4 py-3">Cost</th>
              <th className="px-4 py-3">Created</th>
            </tr>
          </thead>
          <tbody>
            {isLoading ? (
              <tr>
                <td colSpan={5} className="p-4">
                  <Skeleton className="h-8 w-full" />
                </td>
              </tr>
            ) : data?.items.length ? (
              data.items.map((run) => (
                <tr
                  key={run.id}
                  className="border-t border-zinc-100 hover:bg-zinc-50 dark:border-zinc-800 dark:hover:bg-zinc-900/50"
                >
                  <td className="px-4 py-3">
                    <Link
                      href={`/runs/${run.id}`}
                      className="font-mono accent-link"
                    >
                      {run.id.slice(0, 16)}…
                    </Link>
                  </td>
                  <td className="px-4 py-3">
                    <StatusPill status={run.status} />
                  </td>
                  <td className="px-4 py-3 font-mono">{run.totalTokens}</td>
                  <td className="px-4 py-3 font-mono">
                    ${run.totalCostUsd.toFixed(4)}
                  </td>
                  <td className="px-4 py-3 text-zinc-500">
                    {new Date(run.createdAt).toLocaleString()}
                  </td>
                </tr>
              ))
            ) : (
              <tr>
                <td colSpan={5} className="p-8 text-center text-zinc-500">
                  No runs found
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
