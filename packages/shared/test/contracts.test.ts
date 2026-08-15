import { describe, expect, it } from "vitest";

import goldenGraph from "./fixtures/all-nodes.graph.json";
import {
  evaluateCondition,
  renderTemplate,
  validateGraphSpec,
  type RunState,
} from "../src/index.js";

const state: RunState = {
  input: { task: "ship", repeat: true },
  nodes: {
    qa: { passed: true, severity: "low" },
  },
  meta: {
    runId: "019bbf7a-5c01-7d63-9ab7-a7fa83d4a910",
    workflowVersionId: "019bbf7a-5c01-7d63-9ab7-a7fa83d4a911",
    schemaVersion: "1.0",
    startedAt: "2026-07-22T00:00:00.000Z",
    steps: 2,
    tokens: { prompt: 10, completion: 5, total: 15 },
    costUsd: 0,
    traceId: "019bbf7a5c017d639ab7a7fa83d4a912",
    loopCounters: {},
    sessionMemory: {},
  },
};

describe("shared contracts", () => {
  it("validates the all-node golden graph", () => {
    expect(validateGraphSpec(goldenGraph)).toEqual({ valid: true, errors: [] });
  });

  it("rejects unbounded cycles", () => {
    const invalid = JSON.parse(
      JSON.stringify(goldenGraph),
    ) as typeof goldenGraph;
    invalid.edges.push({
      id: "bad_cycle",
      source: "n_done",
      target: "n_done",
    });

    const result = validateGraphSpec(invalid);
    expect(result.valid).toBe(false);
    expect(
      result.errors.some((error) => error.message.includes("bounded Loop")),
    ).toBe(true);
  });

  it("evaluates nested deterministic conditions", () => {
    expect(
      evaluateCondition(
        {
          all: [
            { field: "nodes.qa.passed", op: "eq", value: true },
            {
              any: [
                { field: "meta.steps", op: "lt", value: 3 },
                { field: "input.missing", op: "exists" },
              ],
            },
          ],
        },
        state,
      ),
    ).toBe(true);
  });

  it("renders state paths without evaluating code", () => {
    expect(renderTemplate("Task: {{input.task}}", state)).toBe("Task: ship");
    expect(() =>
      renderTemplate("{{input.constructor.value}}", state),
    ).toThrow();
  });
});
