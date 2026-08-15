import { describe, expect, it } from "vitest";
import { createIdempotencyKey } from "@/lib/utils/idempotency";

describe("createIdempotencyKey", () => {
  it("generates URL-safe unique keys with prefix", () => {
    const key = createIdempotencyKey("run");
    expect(key.startsWith("run-")).toBe(true);
    expect(key).not.toMatch(/[^a-zA-Z0-9-]/);
  });

  it("generates distinct keys", () => {
    const a = createIdempotencyKey("approval");
    const b = createIdempotencyKey("approval");
    expect(a).not.toBe(b);
  });
});
