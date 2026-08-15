"use client";

import { useMutation, useQuery } from "@tanstack/react-query";
import { useParams, useRouter } from "next/navigation";
import Link from "next/link";
import { PageHeader } from "@/components/layout/app-shell";
import { EntityAvatar } from "@/components/common/entity-avatar";
import { Button } from "@/components/ui/button";
import { Card, CardContent, ErrorState, Skeleton } from "@/components/ui/card";
import { useToast } from "@/components/ui/toast";
import { api } from "@/lib/api/endpoints";
import { formatApiError } from "@/lib/api/client";

export default function TemplateDetailPage() {
  const params = useParams<{ id: string }>();
  const router = useRouter();
  const { toast } = useToast();

  const { data, isLoading, error, refetch } = useQuery({
    queryKey: ["template", params.id],
    queryFn: () => api.templates.get(params.id),
  });

  const cloneMutation = useMutation({
    mutationFn: () => api.templates.instantiate(params.id),
    onSuccess: (wf) => {
      toast({ title: "Cloned", variant: "success" });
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

  if (isLoading || !data) {
    return <Skeleton className="h-64 w-full" />;
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title={data.name}
        description={data.description ?? "Template detail"}
        actions={
          <>
            <Link href="/templates">
              <Button variant="secondary">Back</Button>
            </Link>
            <Button
              onClick={() => cloneMutation.mutate()}
              disabled={cloneMutation.isPending}
            >
              Clone workflow
            </Button>
          </>
        }
      />

      <div className="flex items-center gap-4">
        <EntityAvatar id={data.id} type="template" size="lg" />
        <div>
          <p className="text-sm text-zinc-500">
            {data.category ?? "Reference template"}
          </p>
          <p className="text-sm">
            {data.bundle?.workflow?.nodes.length ?? "—"} nodes
          </p>
        </div>
      </div>

      {data.bundle?.agents?.length ? (
        <Card>
          <CardContent className="pt-5">
            <h3 className="mb-2 font-semibold">Included agents</h3>
            <ul className="list-inside list-disc text-sm text-zinc-600">
              {data.bundle.agents.map((a, i) => (
                <li key={i}>
                  {a.name} — {a.role}
                </li>
              ))}
            </ul>
          </CardContent>
        </Card>
      ) : null}
    </div>
  );
}
