"use client";

import { useMutation } from "@tanstack/react-query";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Chat, type ChatMessage } from "@/components/chat";
import { EntityAvatar } from "@/components/common/entity-avatar";
import { PageHeader } from "@/components/layout/app-shell";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { useToast } from "@/components/ui/toast";
import { formatApiError } from "@/lib/api/client";
import { api, type WorkflowGenerateDraft } from "@/lib/api/endpoints";

const WELCOME: ChatMessage = {
  id: "welcome",
  role: "assistant",
  content:
    "What should this workflow do? Describe the trigger, the steps, and any approval or branching you need.",
};

const STARTERS = [
  "Triage inbound requests",
  "Research then write a brief",
  "Review then approve",
];

function draftUpdateChip(draft: WorkflowGenerateDraft): string {
  const types = draft.graphSpec.nodes.map((node) => node.type);
  return `Updated ${draft.name} · ${types.length} nodes (${[...new Set(types)].join(", ")})`;
}

export default function NewWorkflowPage() {
  const router = useRouter();
  const { toast } = useToast();
  const [messages, setMessages] = useState<ChatMessage[]>([WELCOME]);
  const [draft, setDraft] = useState<WorkflowGenerateDraft | null>(null);
  const [canCreate, setCanCreate] = useState(false);

  const generateMutation = useMutation({
    mutationFn: (history: ChatMessage[]) =>
      api.workflows.generate(
        history
          .filter(
            (message) =>
              message.role === "user" || message.role === "assistant",
          )
          .filter((message) => message.id !== WELCOME.id)
          .map((message) => ({
            role: message.role as "user" | "assistant",
            content: message.content,
          })),
      ),
    onSuccess: (result) => {
      setMessages((current) => {
        const next: ChatMessage[] = [
          ...current,
          {
            id: crypto.randomUUID(),
            role: "assistant",
            content: result.message,
          },
        ];
        if (result.draft) {
          next.push({
            id: crypto.randomUUID(),
            role: "system",
            content: draftUpdateChip(result.draft),
          });
        }
        return next;
      });
      setDraft(result.draft);
      setCanCreate(result.canCreate);
    },
  });

  const createMutation = useMutation({
    mutationFn: (ready: WorkflowGenerateDraft) =>
      api.workflows.create({
        name: ready.name.trim(),
        description: ready.description?.trim() || undefined,
        graphSpec: ready.graphSpec,
      }),
    onSuccess: (workflow) => {
      router.push(`/workflows/${workflow.id}/edit`);
    },
    onError: (err) =>
      toast({
        title: "Create failed",
        description: formatApiError(err),
        variant: "error",
      }),
  });

  const onSend = (content: string) => {
    const next: ChatMessage[] = [
      ...messages,
      { id: crypto.randomUUID(), role: "user", content },
    ];
    setMessages(next);
    setCanCreate(false);
    generateMutation.mutate(next);
  };

  return (
    <div className="flex min-h-[calc(100vh-8rem)] flex-col">
      <PageHeader
        title="New workflow"
        description="Describe the process. The copilot drafts a graph you can open in the builder."
        actions={
          <Link href="/workflows">
            <Button variant="secondary">Back</Button>
          </Link>
        }
      />
      <div className="grid min-h-0 flex-1 gap-4 lg:grid-cols-[minmax(0,1fr)_24rem]">
        <Card className="min-h-0 overflow-auto">
          <CardContent className="space-y-4 pt-5">
            <div className="flex items-center justify-between gap-3">
              <p className="font-mono text-[10px] font-semibold uppercase tracking-widest text-muted">
                Draft
              </p>
              {canCreate ? (
                <p className="text-xs text-accent">Ready to create</p>
              ) : (
                <p className="text-xs text-muted">
                  Describe the workflow in the assistant. A graph appears when it is ready.
                </p>
              )}
            </div>
            {draft ? (
              <>
                <div>
                  <p className="text-lg font-semibold text-foreground">
                    {draft.name}
                  </p>
                  {draft.description ? (
                    <p className="mt-1 text-sm text-muted">{draft.description}</p>
                  ) : null}
                </div>
                <ul className="space-y-2">
                  {draft.graphSpec.nodes.map((node) => (
                    <li
                      key={node.id}
                      className="flex items-center justify-between rounded-xl border border-border bg-elevated px-3 py-2 text-sm"
                    >
                      <span>{node.label ?? node.id}</span>
                      <span className="font-mono text-[10px] uppercase tracking-widest text-muted">
                        {node.type}
                      </span>
                    </li>
                  ))}
                </ul>
                <Button
                  onClick={() => createMutation.mutate(draft)}
                  disabled={!canCreate || createMutation.isPending}
                >
                  Create workflow
                </Button>
              </>
            ) : (
              <p className="text-sm text-muted">
                Try a starter on the right, or describe a process in your own words.
              </p>
            )}
          </CardContent>
        </Card>
        <Chat
          className="min-h-[24rem] lg:h-full lg:min-h-0"
          messages={messages}
          onSend={onSend}
          isPending={generateMutation.isPending}
          error={
            generateMutation.error
              ? formatApiError(generateMutation.error)
              : null
          }
          placeholder="Describe the workflow you need"
          suggestions={STARTERS}
          header={
            <div className="flex items-center gap-3">
              <EntityAvatar id="new-workflow-copilot" type="workflow" size="sm" />
              <div>
                <p className="text-sm font-medium text-foreground">Copilot</p>
                <p className="text-xs text-muted">Drafting with you</p>
              </div>
            </div>
          }
        />
      </div>
    </div>
  );
}
