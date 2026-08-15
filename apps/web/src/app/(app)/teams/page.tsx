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
import { Users } from "lucide-react";

export default function TeamsPage() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const { toast } = useToast();

  const { data, isLoading, error, refetch } = useQuery({
    queryKey: ["teams"],
    queryFn: () => api.teams.list({ limit: 100 }),
  });

  const createMutation = useMutation({
    mutationFn: () => api.teams.create({ name: `Team ${Date.now()}` }),
    onSuccess: (team) => {
      void queryClient.invalidateQueries({ queryKey: ["teams"] });
      router.push(`/teams/${team.id}`);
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
        title="Teams"
        description="Groups of agents with supervisor delegation"
        actions={
          <Button
            onClick={() => createMutation.mutate()}
            disabled={createMutation.isPending}
          >
            New team
          </Button>
        }
      />

      {isLoading ? (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          <Skeleton className="h-32" />
        </div>
      ) : data?.items.length ? (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {data.items.map((team) => (
            <EntityCard
              key={team.id}
              id={team.id}
              name={team.name}
              description={team.description}
              type="team"
              href={`/teams/${team.id}`}
              meta={`${team.memberCount} members`}
            />
          ))}
        </div>
      ) : (
        <EmptyState
          title="No teams yet"
          description="Create a team to use in workflow Team nodes."
          icon={<Users className="h-8 w-8" />}
          action={
            <Button onClick={() => createMutation.mutate()}>Create team</Button>
          }
        />
      )}
    </div>
  );
}
