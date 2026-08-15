"use client";

import { useMutation } from "@tanstack/react-query";
import { useState } from "react";
import { Chat, type ChatMessage } from "@/components/chat";
import { EntityAvatar } from "@/components/common/entity-avatar";
import { formatApiError } from "@/lib/api/client";
import { api, type WorkflowGenerateDraft } from "@/lib/api/endpoints";
import type { GraphSpec } from "@aios/shared";

const WELCOME: ChatMessage = {
  id: "welcome",
  role: "assistant",
  content:
    "Want a change? Tell me what to add, remove, or reroute. I will update the canvas; you still save the version.",
};

function historyFrom(messages: ChatMessage[]) {
  return messages
    .filter(
      (message) => message.role === "user" || message.role === "assistant",
    )
    .filter((message) => message.id !== WELCOME.id)
    .map((message) => ({
      role: message.role as "user" | "assistant",
      content: message.content,
    }));
}

export function WorkflowCopilot({
  graphSpec,
  onApplyDraft,
}: {
  graphSpec: GraphSpec | null;
  onApplyDraft: (draft: WorkflowGenerateDraft) => void;
}) {
  const [messages, setMessages] = useState<ChatMessage[]>([WELCOME]);

  const generateMutation = useMutation({
    mutationFn: (history: ChatMessage[]) =>
      api.workflows.generate(historyFrom(history), graphSpec ?? undefined),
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
            content: `Updated ${result.draft.name} · ${result.draft.graphSpec.nodes.length} nodes`,
          });
        }
        return next;
      });
      if (result.canCreate && result.draft) {
        onApplyDraft(result.draft);
      }
    },
  });

  const onSend = (content: string) => {
    const next: ChatMessage[] = [
      ...messages,
      { id: crypto.randomUUID(), role: "user", content },
    ];
    setMessages(next);
    generateMutation.mutate(next);
  };

  return (
    <Chat
      className="h-full min-h-0 rounded-none border-0"
      messages={messages}
      onSend={onSend}
      isPending={generateMutation.isPending}
      error={
        generateMutation.error
          ? formatApiError(generateMutation.error)
          : null
      }
      placeholder="Ask for a change"
      header={
        <div className="flex items-center gap-3">
          <EntityAvatar id="workflow-canvas-copilot" type="workflow" size="sm" />
          <div>
            <p className="text-sm font-medium text-foreground">Copilot</p>
            <p className="text-xs text-muted">Edits stay unsaved until you Save</p>
          </div>
        </div>
      }
    />
  );
}
