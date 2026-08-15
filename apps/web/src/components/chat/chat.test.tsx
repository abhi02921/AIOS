import { fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { Chat } from "./chat";
import type { ChatMessage } from "./types";

const messages: ChatMessage[] = [
  { id: "1", role: "assistant", content: "How can I help?" },
  { id: "2", role: "user", content: "Build a reviewer" },
];

describe("Chat", () => {
  it("pins the transcript to the bottom of the log", () => {
    render(<Chat messages={messages} onSend={vi.fn()} />);
    expect(screen.getByRole("log").firstElementChild).toHaveClass("justify-end");
  });

  it("renders messages by role", () => {
    render(<Chat messages={messages} onSend={vi.fn()} />);
    expect(screen.getByText("How can I help?")).toBeInTheDocument();
    expect(screen.getByText("Build a reviewer")).toBeInTheDocument();
    expect(screen.getByText("Build a reviewer").closest("[data-role]")).toHaveAttribute(
      "data-role",
      "user",
    );
  });

  it("sends on Enter and ignores empty input", async () => {
    const user = userEvent.setup();
    const onSend = vi.fn();
    render(<Chat messages={[]} onSend={onSend} />);
    await user.click(screen.getByRole("button", { name: "Send" }));
    expect(onSend).not.toHaveBeenCalled();
    await user.type(screen.getByLabelText("Message"), "Hello");
    fireEvent.keyDown(screen.getByLabelText("Message"), {
      key: "Enter",
      shiftKey: false,
    });
    expect(onSend).toHaveBeenCalledWith("Hello");
  });

  it("sends a suggestion before the first user message", async () => {
    const user = userEvent.setup();
    const onSend = vi.fn();
    render(
      <Chat
        messages={[{ id: "1", role: "assistant", content: "How can I help?" }]}
        onSend={onSend}
        suggestions={["Support triage"]}
      />,
    );
    await user.click(screen.getByRole("button", { name: "Support triage" }));
    expect(onSend).toHaveBeenCalledWith("Support triage");
  });

  it("renders a system chip", () => {
    render(
      <Chat
        messages={[{ id: "s", role: "system", content: "Updated Name, Model" }]}
        onSend={vi.fn()}
      />,
    );
    expect(screen.getByText("Updated Name, Model").closest("[data-role]")).toHaveAttribute(
      "data-role",
      "system",
    );
  });

  it("shows error and does not send when disabled", async () => {
    const user = userEvent.setup();
    const onSend = vi.fn();
    render(
      <Chat
        messages={[]}
        onSend={onSend}
        disabled
        error="No provider configured"
      />,
    );
    expect(screen.getByRole("alert")).toHaveTextContent("No provider configured");
    await user.type(screen.getByLabelText("Message"), "Hello{Enter}");
    expect(onSend).not.toHaveBeenCalled();
  });
});
