"use client";

import { useQuery } from "@tanstack/react-query";
import Link from "next/link";
import { PageHeader } from "@/components/layout/app-shell";
import { StatusPill } from "@/components/common/status-pill";
import { ErrorState, Skeleton } from "@/components/ui/card";
import { api } from "@/lib/api/endpoints";
import { formatApiError } from "@/lib/api/client";

export default function ApprovalsPage() {
  const { data, isLoading, error, refetch } = useQuery({
    queryKey: ["approvals", "pending"],
    queryFn: () => api.approvals.list({ status: "pending", limit: 100 }),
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
      <PageHeader
        title="Approvals"
        description="Human-in-the-loop review queue"
      />

      {isLoading ? (
        <Skeleton className="h-32 w-full" />
      ) : data?.items.length ? (
        <ul className="divide-y divide-zinc-200 rounded-2xl border border-zinc-200 dark:divide-zinc-800 dark:border-zinc-800">
          {data.items.map((a) => (
            <li key={a.id}>
              <Link
                href={`/approvals/${a.id}`}
                className="flex items-center justify-between px-4 py-4 hover:bg-zinc-50 dark:hover:bg-zinc-900/50"
              >
                <div>
                  <p className="font-medium">{a.title}</p>
                  <p className="text-sm text-zinc-500">
                    Run {a.runId.slice(0, 12)}… ·{" "}
                    {new Date(a.requestedAt).toLocaleString()}
                  </p>
                </div>
                <StatusPill status={a.status} />
              </Link>
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-center text-zinc-500 py-12">No pending approvals</p>
      )}
    </div>
  );
}
