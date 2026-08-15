"use client";

import { useQuery } from "@tanstack/react-query";
import Link from "next/link";
import { PageHeader } from "@/components/layout/app-shell";
import { EntityCard } from "@/components/common/entity-card";
import { Button } from "@/components/ui/button";
import { EmptyState, ErrorState, Skeleton } from "@/components/ui/card";
import { api } from "@/lib/api/endpoints";
import { formatApiError } from "@/lib/api/client";
import { Bot } from "lucide-react";

export default function AgentsPage() {
  const { data, isLoading, error, refetch } = useQuery({
    queryKey: ["agents"],
    queryFn: () => api.agents.list({ limit: 100 }),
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
        title="Agents"
        description="Reusable, versioned AI agents"
        actions={
          <Link href="/agents/new">
            <Button>New agent</Button>
          </Link>
        }
      />

      {isLoading ? (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {[1, 2, 3].map((i) => (
            <Skeleton key={i} className="h-32" />
          ))}
        </div>
      ) : data?.items.length ? (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {data.items.map((agent) => (
            <EntityCard
              key={agent.id}
              id={agent.id}
              name={agent.name}
              description={agent.description}
              type="agent"
              href={`/agents/${agent.id}`}
              meta={`v${agent.versionCount}`}
            />
          ))}
        </div>
      ) : (
        <EmptyState
          title="No agents yet"
          description="Describe the agent you need and we will draft it."
          icon={<Bot className="h-8 w-8" />}
          action={
            <Link href="/agents/new">
              <Button>Create agent</Button>
            </Link>
          }
        />
      )}
    </div>
  );
}
