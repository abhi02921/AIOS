import { describe, expect, it } from "vitest";
import {
  modelSupportsMaxTokens,
  modelSupportsTemperature,
} from "../src/model-sampling.js";

describe("model sampling support", () => {
  it("treats gpt-5 and o-series as reasoning except gpt-5-chat", () => {
    expect(modelSupportsTemperature("gpt-5")).toBe(false);
    expect(modelSupportsTemperature("gpt-5-mini")).toBe(false);
    expect(modelSupportsTemperature("gpt-5-chat-latest")).toBe(true);
    expect(modelSupportsTemperature("o3-mini")).toBe(false);
    expect(modelSupportsTemperature("gpt-4.1")).toBe(true);
    expect(modelSupportsMaxTokens("gpt-5")).toBe(false);
    expect(modelSupportsMaxTokens("gpt-4.1")).toBe(true);
  });
});
