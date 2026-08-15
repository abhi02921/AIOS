"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useRouter } from "next/navigation";
import { PageHeader } from "@/components/layout/app-shell";
import { EntityCard } from "@/components/common/entity-card";
import { Button } from "@/components/ui/button";
import { EmptyState, ErrorState, Skeleton } from "@/components/ui/card";
import { useToast } from "@/components/ui/toast";
import { api } from "@/lib/api/endpoints";
import { formatApiError } from "@/lib/api/client";
import { Layers } from "lucide-react";

export default function WorkflowsPage() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const { toast } = useToast();

  const { data, isLoading, error, refetch } = useQuery({
    queryKey: ["workflows"],
    queryFn: () => api.workflows.list({ limit: 100 }),
  });

  const createMutation = useMutation({
    mutationFn: () =>
      api.workflows.create({ name: `Workflow ${Date.now()}`, description: "" }),
    onSuccess: (wf) => {
      void queryClient.invalidateQueries({ queryKey: ["workflows"] });
      router.push(`/workflows/${wf.id}/edit`);
    },
    onError: (err) =>
      toast({
        title: "Create failed",
        description: formatApiError(err),
        variant: "error",
      }),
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
          <Button
            onClick={() => createMutation.mutate()}
            disabled={createMutation.isPending}
          >
            New workflow
          </Button>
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
          action={
            <Button onClick={() => createMutation.mutate()}>
              Create workflow
            </Button>
          }
        />
      )}
    </div>
  );
}
