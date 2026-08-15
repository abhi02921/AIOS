import { describe, expect, it } from "vitest";
import { samplingForSave, showsMaxTokens, showsTemperature } from "./capabilities";

describe("model sampling visibility", () => {
  it("hides temperature when the model does not support it", () => {
    expect(showsTemperature({ supportsTemperature: false })).toBe(false);
    expect(showsTemperature({ supportsTemperature: true })).toBe(true);
  });

  it("hides max tokens when the model does not support it", () => {
    expect(showsMaxTokens({ supportsMaxTokens: false })).toBe(false);
  });

  it("keeps sampling values when the catalog row is missing", () => {
    expect(
      samplingForSave(undefined, { temperature: 0.4, maxTokens: 2048 }),
    ).toEqual({ temperature: 0.4, maxTokens: 2048 });
  });

  it("clears sampling only when the model explicitly rejects it", () => {
    expect(
      samplingForSave(
        { supportsTemperature: false, supportsMaxTokens: false },
        { temperature: 0.4, maxTokens: 2048 },
      ),
    ).toEqual({ temperature: null, maxTokens: undefined });
  });
});
