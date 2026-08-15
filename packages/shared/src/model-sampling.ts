/** Keep in sync with apps/runtime/src/aios_runtime/router/sampling.py */

export function modelSupportsTemperature(model: string): boolean {
  const lowered = model.toLowerCase();
  if (lowered.startsWith("gpt-5-chat")) {
    return true;
  }
  return !(
    lowered.startsWith("gpt-5") ||
    lowered.startsWith("o1") ||
    lowered.startsWith("o3") ||
    lowered.startsWith("o4")
  );
}

export function modelSupportsMaxTokens(model: string): boolean {
  const lowered = model.toLowerCase();
  if (lowered.startsWith("gpt-5-chat")) {
    return true;
  }
  return !lowered.startsWith("gpt-5");
}
