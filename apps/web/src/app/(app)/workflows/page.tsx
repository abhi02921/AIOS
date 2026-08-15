"use client";

import { useQuery } from "@tanstack/react-query";
import { PageHeader } from "@/components/layout/app-shell";
import { EntityCard } from "@/components/common/entity-card";
import { EmptyState, ErrorState, Skeleton } from "@/components/ui/card";
import { NewWorkflowButton } from "@/components/workflow/new-workflow-modal";
import { api } from "@/lib/api/endpoints";
import { formatApiError } from "@/lib/api/client";
import { Layers } from "lucide-react";

export default function WorkflowsPage() {
  const { data, isLoading, error, refetch } = useQuery({
    queryKey: ["workflows"],
    queryFn: () => api.workflows.list({ limit: 100 }),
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
        title="Workflows"
        description="Design and version multi-agent workflows"
        actions={
          <NewWorkflowButton>New workflow</NewWorkflowButton>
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
          {data.items.map((wf) => (
            <EntityCard
              key={wf.id}
              id={wf.id}
              name={wf.name}
              description={wf.description}
              type="workflow"
              href={`/workflows/${wf.id}/edit`}
              meta={`${wf.runCount} runs · v${wf.versionCount}`}
            />
          ))}
        </div>
      ) : (
        <EmptyState
          title="No workflows yet"
          description="Start from scratch or clone a template."
          icon={<Layers className="h-8 w-8" />}
          action={<NewWorkflowButton>Create workflow</NewWorkflowButton>}
        />
      )}
    </div>
  );
}
