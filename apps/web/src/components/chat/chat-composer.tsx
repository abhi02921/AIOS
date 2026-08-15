import { Send } from "lucide-react";
import { useState, type FormEvent, type KeyboardEvent } from "react";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";

export function ChatComposer({
  onSend,
  disabled = false,
  isPending = false,
  placeholder = "Message",
}: {
  onSend: (content: string) => void;
  disabled?: boolean;
  isPending?: boolean;
  placeholder?: string;
}) {
  const [value, setValue] = useState("");
  const blocked = disabled || isPending;

  const submit = () => {
    const content = value.trim();
    if (!content || blocked) {
      return;
    }
    onSend(content);
    setValue("");
  };

  const onSubmit = (event: FormEvent) => {
    event.preventDefault();
    submit();
  };

  const onKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (event.key === "Enter" && !event.shiftKey) {
      event.preventDefault();
      submit();
    }
  };

  return (
    <form className="px-3 pb-3" onSubmit={onSubmit}>
      <Label htmlFor="chat-composer" className="sr-only">
        Message
      </Label>
      <div className="flex items-end gap-2 rounded-2xl border border-border bg-elevated px-3 py-2 shadow-sm">
        <textarea
          id="chat-composer"
          name="chat-composer"
          rows={1}
          value={value}
          placeholder={placeholder}
          disabled={blocked}
          onChange={(event) => setValue(event.target.value)}
          onKeyDown={onKeyDown}
          className="min-h-10 flex-1 resize-none bg-transparent py-2 text-sm text-foreground outline-none placeholder:text-muted disabled:opacity-50"
        />
        <Button
          type="submit"
          size="icon"
          disabled={blocked}
          aria-label="Send"
          className="h-8 w-8 shrink-0 rounded-lg"
        >
          <Send className="h-3.5 w-3.5" />
        </Button>
      </div>
    </form>
  );
}
