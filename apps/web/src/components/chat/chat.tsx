import { useEffect, useRef, type ReactNode } from "react";
import { cn } from "@/lib/utils/cn";
import { ChatComposer } from "./chat-composer";
import { ChatMessageBubble } from "./chat-message";
import type { ChatMessage } from "./types";

export interface ChatProps {
  messages: ChatMessage[];
  onSend: (content: string) => void;
  isPending?: boolean;
  error?: string | null;
  disabled?: boolean;
  placeholder?: string;
  emptyState?: ReactNode;
  footer?: ReactNode;
  header?: ReactNode;
  suggestions?: string[];
  className?: string;
}

export function Chat({
  messages,
  onSend,
  isPending = false,
  error = null,
  disabled = false,
  placeholder,
  emptyState,
  footer,
  header,
  suggestions,
  className,
}: ChatProps) {
  const logRef = useRef<HTMLDivElement>(null);
  const hasUser = messages.some((message) => message.role === "user");
  const showSuggestions = Boolean(suggestions?.length) && !hasUser && !isPending;

  useEffect(() => {
    const node = logRef.current;
    if (!node) {
      return;
    }
    node.scrollTop = node.scrollHeight;
  }, [messages, isPending]);

  return (
    <div
      className={cn(
        "flex min-h-0 flex-1 flex-col overflow-hidden rounded-2xl border border-border bg-surface",
        className,
      )}
    >
      {header ? (
        <div className="border-b border-border px-4 py-3">{header}</div>
      ) : null}
      <div
        ref={logRef}
        role="log"
        aria-live="polite"
        aria-relevant="additions"
        className="min-h-0 flex-1 overflow-y-auto px-4 py-4"
      >
        <div className="flex min-h-full flex-col justify-end gap-4">
          {messages.length === 0
            ? (emptyState ?? (
                <p className="text-sm text-muted">No messages yet.</p>
              ))
            : messages.map((message) => (
                <ChatMessageBubble key={message.id} message={message} />
              ))}
          {isPending ? (
            <p className="flex items-center gap-2 text-xs text-muted" aria-live="polite">
              <span className="inline-block h-1.5 w-1.5 animate-pulse rounded-full bg-accent" />
              Working…
            </p>
          ) : null}
        </div>
      </div>
      {error ? (
        <p role="alert" className="px-4 pb-2 text-sm text-rose-600">
          {error}
        </p>
      ) : null}
      {footer ? <div className="px-4 pb-2">{footer}</div> : null}
      {showSuggestions ? (
        <div className="flex flex-wrap gap-2 px-3 pb-2">
          {suggestions?.map((suggestion) => (
            <button
              key={suggestion}
              type="button"
              disabled={disabled}
              onClick={() => onSend(suggestion)}
              className="rounded-full border border-border bg-elevated px-2.5 py-1 text-xs text-foreground hover:border-accent disabled:opacity-50"
            >
              {suggestion}
            </button>
          ))}
        </div>
      ) : null}
      <ChatComposer
        onSend={onSend}
        disabled={disabled}
        isPending={isPending}
        placeholder={placeholder}
      />
    </div>
  );
}
