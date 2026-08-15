"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useRouter } from "next/navigation";
import { PageHeader } from "@/components/layout/app-shell";
import { EntityCard } from "@/components/common/entity-card";
import { Button } from "@/components/ui/button";
import { Card, EmptyState, ErrorState, Skeleton } from "@/components/ui/card";
import { useToast } from "@/components/ui/toast";
import { api } from "@/lib/api/endpoints";
import { formatApiError } from "@/lib/api/client";
import { Layers } from "lucide-react";

export default function TemplatesPage() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const { toast } = useToast();

  const { data, isLoading, error, refetch } = useQuery({
    queryKey: ["templates"],
    queryFn: () => api.templates.list({ limit: 100 }),
  });

  const cloneMutation = useMutation({
    mutationFn: (id: string) => api.templates.instantiate(id),
    onSuccess: (wf) => {
      toast({
        title: "Template cloned",
        description: `Workflow ${wf.workflowId.slice(0, 8)} created`,
        variant: "success",
      });
      void queryClient.invalidateQueries({ queryKey: ["workflows"] });
      router.push(`/workflows/${wf.workflowId}/edit`);
    },
    onError: (err) =>
      toast({
        title: "Clone failed",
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
        title="Templates"
        description="Clone reference workflows to learn and customize"
      />

      {isLoading ? (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {[1, 2].map((i) => (
            <Skeleton key={i} className="h-40" />
          ))}
        </div>
      ) : data?.items.length ? (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {data.items.map((t) => (
            <Card key={t.id} className="flex flex-col">
              <EntityCard
                id={t.id}
                name={t.name}
                description={t.description}
                type="template"
                href={`/templates/${t.id}`}
                meta={t.category}
              />
              <div className="px-4 pb-4">
                <Button
                  size="sm"
                  className="w-full"
                  onClick={() => cloneMutation.mutate(t.id)}
                  disabled={cloneMutation.isPending}
                >
                  Clone to workspace
                </Button>
              </div>
            </Card>
          ))}
        </div>
      ) : (
        <EmptyState
          title="No templates"
          description="Bundled templates appear here when seeded."
          icon={<Layers className="h-8 w-8" />}
        />
      )}
    </div>
  );
}
