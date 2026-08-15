"use client";

import { useQuery } from "@tanstack/react-query";
import Link from "next/link";
import { Bot, Layers, Play, Plus, Workflow } from "lucide-react";
import { PageHeader } from "@/components/layout/app-shell";
import { EntityCard } from "@/components/common/entity-card";
import { StatusPill } from "@/components/common/status-pill";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  EmptyState,
  ErrorState,
  Skeleton,
} from "@/components/ui/card";
import { NewWorkflowButton } from "@/components/workflow/new-workflow-modal";
import { api } from "@/lib/api/endpoints";

export default function DashboardPage() {
  const {
    data: runs,
    error: runsError,
    isLoading: runsLoading,
    refetch: refetchRuns,
  } = useQuery({
    queryKey: ["runs", "recent"],
    queryFn: () => api.runs.list({ limit: 5 }),
  });

  const {
    data: approvals,
    error: approvalsError,
    refetch: refetchApprovals,
  } = useQuery({
    queryKey: ["approvals", "pending"],
    queryFn: () => api.approvals.list({ status: "pending", limit: 5 }),
  });

  const {
    data: agents,
    error: agentsError,
    refetch: refetchAgents,
  } = useQuery({
    queryKey: ["agents", "dashboard"],
    queryFn: () => api.agents.list({ limit: 6 }),
  });

  const {
    data: workflows,
    error: workflowsError,
    refetch: refetchWorkflows,
  } = useQuery({
    queryKey: ["workflows", "dashboard"],
    queryFn: () => api.workflows.list({ limit: 6 }),
  });

  const queryError =
    runsError ?? approvalsError ?? agentsError ?? workflowsError;
  const latestRun = runs?.items[0];

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Dashboard // Live"
        title="Command center"
        description="Build, run, and monitor AI agent workflows"
        actions={
          <>
            <NewWorkflowButton>
              <Plus className="h-4 w-4" /> New workflow
            </NewWorkflowButton>
            <Link href="/templates">
              <Button variant="secondary">
                <Layers className="h-4 w-4" /> Templates
              </Button>
            </Link>
          </>
        }
      />

      {queryError ? (
        <ErrorState
          message={
            queryError instanceof Error
              ? queryError.message
              : "Unable to load dashboard data."
          }
          onRetry={() => {
            void Promise.all([
              refetchRuns(),
              refetchApprovals(),
              refetchAgents(),
              refetchWorkflows(),
            ]);
          }}
        />
      ) : (
        <>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <Card>
              <CardContent className="pt-5">
                <p className="font-mono text-[10px] uppercase tracking-widest text-muted">
                  Agents
                </p>
                <p className="mt-1 font-mono text-3xl font-semibold text-accent">
                  {agents?.items.length ?? 0}
                </p>
              </CardContent>
            </Card>
            <Card>
              <CardContent className="pt-5">
                <p className="font-mono text-[10px] uppercase tracking-widest text-muted">
                  Workflows
                </p>
                <p className="mt-1 font-mono text-3xl font-semibold text-accent">
                  {workflows?.items.length ?? 0}
                </p>
              </CardContent>
            </Card>
            <Card>
              <CardContent className="pt-5">
                <p className="font-mono text-[10px] uppercase tracking-widest text-muted">
                  Approvals
                </p>
                <p className="mt-1 font-mono text-3xl font-semibold text-accent">
                  {approvals?.items.length ?? 0}
                </p>
              </CardContent>
            </Card>
            <Card>
              <CardContent className="pt-5">
                <p className="font-mono text-[10px] uppercase tracking-widest text-muted">
                  Latest run
                </p>
                <div className="mt-2">
                  {latestRun ? (
                    <StatusPill status={latestRun.status} />
                  ) : (
                    <span className="text-sm text-muted">Idle</span>
                  )}
                </div>
              </CardContent>
            </Card>
          </div>

          <div className="grid gap-4 md:grid-cols-12">
            <Card className="md:col-span-7">
              <CardHeader>
                <CardTitle className="flex items-center gap-2">
                  <Play className="h-4 w-4" /> Recent runs
                </CardTitle>
              </CardHeader>
              <CardContent>
                {runsLoading ? (
                  <div className="space-y-2">
                    <Skeleton className="h-12 w-full" />
                    <Skeleton className="h-12 w-full" />
                  </div>
                ) : runs?.items.length ? (
                  <ul className="divide-y divide-zinc-100 dark:divide-zinc-800">
                    {runs.items.map((run) => (
                      <li key={run.id}>
                        <Link
                          href={`/runs/${run.id}`}
                          className="flex items-center justify-between py-3 hover:text-accent"
                        >
                          <span className="font-mono text-sm">
                            {run.id.slice(0, 12)}…
                          </span>
                          <StatusPill status={run.status} />
                        </Link>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <EmptyState
                    title="No runs yet"
                    description="Create a workflow and run it to see activity here."
                    action={
                      <Link href="/workflows">
                        <Button size="sm">Browse workflows</Button>
                      </Link>
                    }
                  />
                )}
              </CardContent>
            </Card>

            <Card className="md:col-span-5">
              <CardHeader>
                <CardTitle>Pending approvals</CardTitle>
              </CardHeader>
              <CardContent>
                {approvals?.items.length ? (
                  <ul className="space-y-2">
                    {approvals.items.map((a) => (
                      <li key={a.id}>
                        <Link
                          href={`/approvals/${a.id}`}
                          className="block rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-sm hover:bg-amber-100 dark:border-amber-900 dark:bg-amber-950/30"
                        >
                          {a.title}
                        </Link>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="text-sm text-zinc-500">No pending approvals</p>
                )}
              </CardContent>
            </Card>
          </div>

          <section>
            <h2 className="mb-3 flex items-center gap-2 text-lg font-semibold">
              <Bot className="h-5 w-5" /> Your agents
            </h2>
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {agents?.items.map((agent) => (
                <EntityCard
                  key={agent.id}
                  id={agent.id}
                  name={agent.name}
                  description={agent.description}
                  type="agent"
                  href={`/agents/${agent.id}`}
                  meta={`v${agent.versionCount}`}
                />
              )) ?? null}
            </div>
          </section>

          <section>
            <h2 className="mb-3 flex items-center gap-2 text-lg font-semibold">
              <Workflow className="h-5 w-5" /> Your workflows
            </h2>
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {workflows?.items.map((wf) => (
                <EntityCard
                  key={wf.id}
                  id={wf.id}
                  name={wf.name}
                  description={wf.description}
                  type="workflow"
                  href={`/workflows/${wf.id}/edit`}
                  meta={`${wf.runCount} runs · v${wf.versionCount}`}
                />
              )) ?? null}
            </div>
          </section>
        </>
      )}
    </div>
  );
}
