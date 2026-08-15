import type { Condition, JsonValue, RunState } from "./types.js";

export class PathResolutionError extends Error {
  constructor(readonly path: string) {
    super(`Unable to resolve path "${path}".`);
    this.name = "PathResolutionError";
  }
}

export function resolvePath(source: unknown, path: string): unknown {
  const segments = path.split(".").filter(Boolean);
  const forbiddenSegments = new Set(["__proto__", "constructor", "prototype"]);
  let current: unknown = source;

  for (const segment of segments) {
    if (
      forbiddenSegments.has(segment) ||
      current === null ||
      typeof current !== "object" ||
      !Object.hasOwn(current, segment)
    ) {
      throw new PathResolutionError(path);
    }
    current = (current as Record<string, unknown>)[segment];
  }
  return current;
}

function comparableNumber(value: unknown, field: string) {
  const number = typeof value === "number" ? value : Number(value);
  if (!Number.isFinite(number)) {
    throw new TypeError(`Condition field "${field}" is not numeric.`);
  }
  return number;
}

function evaluateLeaf(
  field: string,
  op: Extract<Condition, { field: string }>["op"],
  expected: JsonValue | undefined,
  state: RunState,
) {
  let actual: unknown;
  try {
    actual = resolvePath(state, field);
  } catch (error) {
    if (op === "exists" && error instanceof PathResolutionError) return false;
    throw error;
  }

  switch (op) {
    case "exists":
      return actual !== null && actual !== undefined;
    case "eq":
      return actual === expected;
    case "ne":
      return actual !== expected;
    case "gt":
      return (
        comparableNumber(actual, field) > comparableNumber(expected, field)
      );
    case "gte":
      return (
        comparableNumber(actual, field) >= comparableNumber(expected, field)
      );
    case "lt":
      return (
        comparableNumber(actual, field) < comparableNumber(expected, field)
      );
    case "lte":
      return (
        comparableNumber(actual, field) <= comparableNumber(expected, field)
      );
    case "contains":
      if (typeof actual === "string" && typeof expected === "string") {
        return actual.includes(expected);
      }
      if (Array.isArray(actual)) return actual.includes(expected);
      throw new TypeError(`Condition field "${field}" cannot use "contains".`);
    case "in":
      if (!Array.isArray(expected)) {
        throw new TypeError(
          `Condition "in" value for "${field}" must be an array.`,
        );
      }
      return expected.includes(actual as JsonValue);
  }
}

export function evaluateCondition(
  condition: Condition,
  state: RunState,
): boolean {
  if ("all" in condition) {
    return condition.all.every((child) => evaluateCondition(child, state));
  }
  if ("any" in condition) {
    return condition.any.some((child) => evaluateCondition(child, state));
  }
  return evaluateLeaf(condition.field, condition.op, condition.value, state);
}

const TEMPLATE_PATTERN = /\{\{\s*([A-Za-z0-9_.-]+)\s*\}\}/g;

export function renderTemplate(template: string, state: RunState): string {
  return template.replace(TEMPLATE_PATTERN, (_, path: string) => {
    const value = resolvePath(state, path);
    return typeof value === "string" ? value : JSON.stringify(value);
  });
}
