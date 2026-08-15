import { ToolKind } from '@aios/shared';
import type { JsonSchema } from '@aios/shared';
import { HTTP_REQUEST_TOOL_KEY } from './tools.constants';

/** Canonical seeded tool definitions — must match DML seed rows. */
export const SEEDED_TOOL_DEFINITIONS = [
  {
    key: HTTP_REQUEST_TOOL_KEY,
    name: 'HTTP Request',
    description:
      'SSRF-safe HTTP tool for GET/POST/PUT/PATCH/DELETE requests with bounded timeout and response size.',
    kind: ToolKind.HTTP,
    configSchema: {
      type: 'object',
      required: ['method', 'url'],
      additionalProperties: false,
      properties: {
        method: {
          type: 'string',
          enum: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE'],
        },
        url: {
          type: 'string',
          minLength: 1,
        },
        headers: {
          type: 'object',
          additionalProperties: { type: 'string' },
        },
        body: {},
        timeoutSeconds: {
          type: 'integer',
          minimum: 1,
          maximum: 120,
        },
      },
    } satisfies JsonSchema,
  },
  {
    key: 'json_transform',
    name: 'JSON Transform',
    description: 'Pick, merge, or stringify JSON values.',
    kind: ToolKind.BUILTIN,
    configSchema: {
      type: 'object',
      required: ['operation'],
      additionalProperties: false,
      properties: {
        operation: {
          type: 'string',
          enum: ['pick', 'merge', 'stringify'],
        },
        input: {},
        fields: { type: 'array', items: { type: 'string' } },
        value: {},
      },
    } satisfies JsonSchema,
  },
] as const;

export type SeededToolDefinition = (typeof SEEDED_TOOL_DEFINITIONS)[number];
