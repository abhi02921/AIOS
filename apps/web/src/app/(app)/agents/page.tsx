"use client";

import { ModelProvider, MemoryType } from "@aios/shared";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useRouter } from "next/navigation";
import { PageHeader } from "@/components/layout/app-shell";
import { EntityCard } from "@/components/common/entity-card";
import { Button } from "@/components/ui/button";
import { EmptyState, ErrorState, Skeleton } from "@/components/ui/card";
import { useToast } from "@/components/ui/toast";
import { api } from "@/lib/api/endpoints";
import { formatApiError } from "@/lib/api/client";
import { Bot } from "lucide-react";

export default function AgentsPage() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const { toast } = useToast();

  const { data, isLoading, error, refetch } = useQuery({
    queryKey: ["agents"],
    queryFn: () => api.agents.list({ limit: 100 }),
  });

  const createMutation = useMutation({
    mutationFn: () =>
      api.agents.create({
        name: `Agent ${Date.now()}`,
        role: "Assistant",
        goal: "Help complete tasks",
        systemPrompt: "You are a helpful AI assistant.",
        modelProvider: ModelProvider.OLLAMA,
        modelId: "llama3.2",
        temperature: 0.7,
        memoryType: MemoryType.SESSION,
        retryMax: 2,
        retryBackoffMs: 1000,
      }),
    onSuccess: (agent) => {
      void queryClient.invalidateQueries({ queryKey: ["agents"] });
      router.push(`/agents/${agent.id}`);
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
        title="Agents"
        description="Reusable, versioned AI agents"
        actions={
          <Button
            onClick={() => createMutation.mutate()}
            disabled={createMutation.isPending}
          >
            New agent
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
          description="Create an agent to use in workflow nodes."
          icon={<Bot className="h-8 w-8" />}
          action={
            <Button onClick={() => createMutation.mutate()}>
              Create agent
            </Button>
          }
        />
      )}
    </div>
  );
}
