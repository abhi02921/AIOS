"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useParams } from "next/navigation";
import Link from "next/link";
import { useState } from "react";
import { PageHeader } from "@/components/layout/app-shell";
import { EntityAvatar } from "@/components/common/entity-avatar";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label, Select } from "@/components/ui/label";
import { Card, CardContent, ErrorState, Skeleton } from "@/components/ui/card";
import { useToast } from "@/components/ui/toast";
import { api } from "@/lib/api/endpoints";
import { formatApiError } from "@/lib/api/client";

function TeamEditorForm({
  teamId,
  initialName,
  initialSupervisorAgentId,
  initialMembers,
  agents,
}: {
  teamId: string;
  initialName: string;
  initialSupervisorAgentId: string;
  initialMembers: Array<{ agentId: string; role: string; order: number }>;
  agents: Array<{ id: string; name: string }>;
}) {
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const [members, setMembers] = useState(initialMembers);

  const saveMutation = useMutation({
    mutationFn: async (payload: {
      name: string;
      supervisorAgentId: string;
      members: Array<{
        agentRef: { agentId: string };
        role: string;
        order: number;
      }>;
    }) => {
      await api.teams.update(teamId, {
        name: payload.name,
        supervisorConfig: payload.supervisorAgentId
          ? {
              agentId: payload.supervisorAgentId,
              strategy: "round_robin",
              maxTurns: 5,
              retryMax: 2,
            }
          : {},
      });
      await api.teams.setMembers(teamId, payload.members);
    },
    onSuccess: () => {
      toast({ title: "Team saved", variant: "success" });
      void queryClient.invalidateQueries({ queryKey: ["team", teamId] });
    },
    onError: (err) =>
      toast({
        title: "Save failed",
        description: formatApiError(err),
        variant: "error",
      }),
  });

  const handleSubmit = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const formData = new FormData(event.currentTarget);
    const name = String(formData.get("name") ?? initialName);
    const supervisorAgentId = String(formData.get("supervisor") ?? "");
    const submittedMembers = members.map((member, i) => ({
      agentRef: { agentId: member.agentId },
      role: member.role || "member",
      order: i,
    }));

    saveMutation.mutate({
      name,
      supervisorAgentId,
      members: submittedMembers,
    });
  };

  return (
    <form className="space-y-6" onSubmit={handleSubmit}>
      <Card>
        <CardContent className="space-y-4 pt-5">
          <div>
            <Label htmlFor="team-name">Name</Label>
            <Input id="team-name" name="name" defaultValue={initialName} />
          </div>
          <div>
            <Label htmlFor="supervisor">Supervisor agent</Label>
            <Select
              id="supervisor"
              name="supervisor"
              defaultValue={initialSupervisorAgentId}
            >
              <option value="">None</option>
              {agents.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.name}
                </option>
              ))}
            </Select>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardContent className="pt-5">
          <h3 className="mb-3 font-semibold">Members</h3>
          <ul className="space-y-3">
            {members.map((member, idx) => (
              <li
                key={`${member.agentId}-${idx}`}
                className="grid grid-cols-[1fr_1fr_auto] gap-2 rounded-xl border p-3 dark:border-zinc-700"
              >
                <Select
                  value={member.agentId}
                  onChange={(event) =>
                    setMembers((current) =>
                      current.map((item, index) =>
                        index === idx
                          ? { ...item, agentId: event.target.value }
                          : item,
                      ),
                    )
                  }
                  aria-label={`Member ${idx + 1} agent`}
                >
                  {agents
                    .filter(
                      (agent) =>
                        agent.id === member.agentId ||
                        !members.some((item) => item.agentId === agent.id),
                    )
                    .map((a) => (
                      <option key={a.id} value={a.id}>
                        {a.name}
                      </option>
                    ))}
                </Select>
                <Input
                  value={member.role}
                  onChange={(event) =>
                    setMembers((current) =>
                      current.map((item, index) =>
                        index === idx
                          ? { ...item, role: event.target.value }
                          : item,
                      ),
                    )
                  }
                  placeholder="Role in team"
                  aria-label={`Member ${idx + 1} role`}
                />
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={() =>
                    setMembers((current) =>
                      current.filter((_, index) => index !== idx),
                    )
                  }
                  aria-label={`Remove member ${idx + 1}`}
                >
                  Remove
                </Button>
              </li>
            ))}
          </ul>
          <Button
            type="button"
            size="sm"
            variant="secondary"
            className="mt-3"
            disabled={agents.length === 0 || members.length >= agents.length}
            onClick={() => {
              const firstUnused =
                agents.find(
                  (agent) =>
                    !members.some((member) => member.agentId === agent.id),
                ) ?? agents[0];
              if (firstUnused) {
                setMembers((current) => [
                  ...current,
                  {
                    agentId: firstUnused.id,
                    role: "member",
                    order: current.length,
                  },
                ]);
              }
            }}
          >
            Add member
          </Button>
        </CardContent>
      </Card>

      <Button type="submit" disabled={saveMutation.isPending}>
        Save team
      </Button>
    </form>
  );
}

export default function TeamEditorPage() {
  const params = useParams<{ id: string }>();

  const {
    data: team,
    isLoading,
    error,
    refetch,
  } = useQuery({
    queryKey: ["team", params.id],
    queryFn: () => api.teams.get(params.id),
  });

  const { data: agents } = useQuery({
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

  if (isLoading || !team) {
    return <Skeleton className="h-96 w-full" />;
  }

  const sup = team.supervisorConfig as { agentId?: string } | undefined;

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <PageHeader
        title={team.name}
        description="Configure team roster and supervisor"
        actions={
          <Link href="/teams">
            <Button variant="secondary">Back</Button>
          </Link>
        }
      />

      <div className="flex items-center gap-4">
        <EntityAvatar id={team.id} type="team" size="lg" />
      </div>

      <TeamEditorForm
        key={team.updatedAt}
        teamId={team.id}
        initialName={team.name}
        initialSupervisorAgentId={sup?.agentId ?? ""}
        initialMembers={(team.members ?? []).map((m) => ({
          agentId: m.agentId,
          role: m.role,
          order: m.order,
        }))}
        agents={agents?.items ?? []}
      />
    </div>
  );
}
