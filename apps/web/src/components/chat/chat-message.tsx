import { Sparkles } from "lucide-react";
import { cn } from "@/lib/utils/cn";
import type { ChatMessage } from "./types";

export function ChatMessageBubble({ message }: { message: ChatMessage }) {
  const isUser = message.role === "user";
  const isSystem = message.role === "system";

  if (isSystem) {
    return (
      <div data-role="system" className="flex justify-start">
        <p className="rounded-full border border-border bg-accent-muted px-2.5 py-1 text-xs text-foreground">
          {message.content}
        </p>
      </div>
    );
  }

  return (
    <div
      data-role={message.role}
      className={cn("flex", isUser ? "justify-end" : "justify-start")}
    >
      {isUser ? (
        <p className="max-w-[85%] whitespace-pre-wrap rounded-2xl bg-elevated px-3 py-2 text-sm leading-relaxed text-foreground">
          {message.content}
        </p>
      ) : (
        <div className="flex max-w-[92%] gap-2">
          <Sparkles
            className="mt-0.5 h-3.5 w-3.5 shrink-0 text-accent"
            aria-hidden
          />
          <p className="whitespace-pre-wrap text-sm leading-relaxed text-foreground">
            {message.content}
          </p>
        </div>
      )}
    </div>
  );
}
