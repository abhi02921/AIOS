import "@testing-library/jest-dom/vitest";
import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { StatusPill } from "@/components/common/status-pill";

describe("StatusPill", () => {
  it("renders accessible status label", () => {
    render(<StatusPill status="running" />);
    expect(screen.getByText("Running")).toBeInTheDocument();
  });

  it("maps awaiting_approval status", () => {
    render(<StatusPill status="awaiting_approval" />);
    expect(screen.getByText("Awaiting approval")).toBeInTheDocument();
  });
});
