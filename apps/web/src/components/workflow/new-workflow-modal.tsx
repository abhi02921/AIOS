"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useRouter } from "next/navigation";
import { useEffect, useState, type ReactNode } from "react";
import { Bot, Pencil } from "lucide-react";
import { Button, type ButtonProps } from "@/components/ui/button";
import { useToast } from "@/components/ui/toast";
import { formatApiError } from "@/lib/api/client";
import { api } from "@/lib/api/endpoints";

export function NewWorkflowButton({
  children = "New workflow",
  ...buttonProps
}: ButtonProps & { children?: ReactNode }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button {...buttonProps} onClick={() => setOpen(true)}>
        {children}
      </Button>
      {open ? <NewWorkflowModal onClose={() => setOpen(false)} /> : null}
    </>
  );
}

function NewWorkflowModal({ onClose }: { onClose: () => void }) {
  const router = useRouter();
  const queryClient = useQueryClient();
  const { toast } = useToast();

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const createBlank = useMutation({
    mutationFn: () =>
      api.workflows.create({
        name: `Workflow ${Date.now()}`,
        description: "",
      }),
    onSuccess: (workflow) => {
      void queryClient.invalidateQueries({ queryKey: ["workflows"] });
      onClose();
      router.push(`/workflows/${workflow.id}/edit`);
    },
    onError: (err) =>
      toast({
        title: "Create failed",
        description: formatApiError(err),
        variant: "error",
      }),
  });

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4 backdrop-blur-sm"
      role="presentation"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="new-workflow-title"
        className="w-full max-w-lg rounded-2xl border border-border bg-surface p-5 shadow-2xl"
        onClick={(event) => event.stopPropagation()}
      >
        <h2
          id="new-workflow-title"
          className="text-lg font-semibold text-foreground"
        >
          New workflow
        </h2>
        <p className="mt-1 text-sm text-muted">How do you want to create it?</p>
        <div className="mt-4 grid gap-3 sm:grid-cols-2">
          <button
            type="button"
            className="rounded-xl border border-border p-4 text-left transition-colors hover:border-accent hover:bg-elevated"
            onClick={() => {
              onClose();
              router.push("/workflows/new");
            }}
          >
            <Bot className="h-5 w-5 text-accent" />
            <p className="mt-2 text-sm font-semibold">Create with AI</p>
            <p className="mt-1 text-xs text-muted">
              Describe the process and copilot drafts the graph.
            </p>
          </button>
          <button
            type="button"
            disabled={createBlank.isPending}
            className="rounded-xl border border-border p-4 text-left transition-colors hover:border-accent hover:bg-elevated disabled:opacity-50"
            onClick={() => createBlank.mutate()}
          >
            <Pencil className="h-5 w-5 text-accent" />
            <p className="mt-2 text-sm font-semibold">Start on canvas</p>
            <p className="mt-1 text-xs text-muted">
              Open a blank workflow and design it yourself.
            </p>
          </button>
        </div>
      </div>
    </div>
  );
}
