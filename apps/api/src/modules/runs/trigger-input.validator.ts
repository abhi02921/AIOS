import type { JsonObject, JsonSchema } from '@aios/shared';
import { validationProblem } from '../workspaces/exceptions/problem.exception.js';

export function validateTriggerInputs(
  inputSchema: JsonSchema,
  inputs: JsonObject,
): void {
  const required = Array.isArray(inputSchema.required)
    ? (inputSchema.required as string[])
    : [];
  const errors: Array<{ field: string; message: string }> = [];

  for (const field of required) {
    if (!(field in inputs)) {
      errors.push({
        field: `inputs.${field}`,
        message: 'Required input is missing',
      });
    }
  }

  const properties =
    inputSchema.properties && typeof inputSchema.properties === 'object'
      ? (inputSchema.properties as Record<string, { type?: string }>)
      : {};

  for (const [field, value] of Object.entries(inputs)) {
    const schema = properties[field];
    if (!schema?.type) {
      continue;
    }
    const actual = Array.isArray(value) ? 'array' : typeof value;
    if (
      schema.type !== actual &&
      !(schema.type === 'integer' && actual === 'number')
    ) {
      errors.push({
        field: `inputs.${field}`,
        message: `Expected ${schema.type}, received ${actual}`,
      });
    }
  }

  if (errors.length > 0) {
    throw validationProblem(
      'Run inputs failed trigger inputSchema validation',
      undefined,
      errors,
    );
  }
}
