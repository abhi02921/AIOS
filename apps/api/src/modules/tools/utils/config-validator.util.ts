import type { JsonSchema, JsonValue } from '@aios/shared';

export interface ConfigValidationError {
  field: string;
  message: string;
}

export interface ConfigValidationResult {
  valid: boolean;
  errors: ConfigValidationError[];
}

function typeOf(value: JsonValue | undefined): string {
  if (value === null) return 'null';
  if (Array.isArray(value)) return 'array';
  return typeof value;
}

function joinPath(base: string, segment: string): string {
  if (!base) return segment;
  if (/^\d+$/.test(segment)) return `${base}[${segment}]`;
  return `${base}.${segment}`;
}

function validateType(
  schema: JsonSchema,
  value: JsonValue | undefined,
  path: string,
  errors: ConfigValidationError[],
): void {
  const expected = schema.type as string | undefined;
  if (!expected) return;

  const actual = typeOf(value);
  if (expected === 'integer') {
    if (actual !== 'number' || !Number.isInteger(value)) {
      errors.push({
        field: path || 'root',
        message: 'Expected integer',
      });
    }
    return;
  }

  if (actual !== expected) {
    errors.push({
      field: path || 'root',
      message: `Expected ${expected}`,
    });
  }
}

function validateEnum(
  schema: JsonSchema,
  value: JsonValue | undefined,
  path: string,
  errors: ConfigValidationError[],
): void {
  const values = schema.enum as JsonValue[] | undefined;
  if (!values?.length) return;
  if (!values.some((candidate) => candidate === value)) {
    errors.push({
      field: path || 'root',
      message: `Value must be one of: ${values.map(String).join(', ')}`,
    });
  }
}

function validateStringConstraints(
  schema: JsonSchema,
  value: JsonValue | undefined,
  path: string,
  errors: ConfigValidationError[],
): void {
  if (typeof value !== 'string') return;

  if (typeof schema.minLength === 'number' && value.length < schema.minLength) {
    errors.push({
      field: path,
      message: `Must be at least ${schema.minLength} characters`,
    });
  }

  if (typeof schema.maxLength === 'number' && value.length > schema.maxLength) {
    errors.push({
      field: path,
      message: `Must be at most ${schema.maxLength} characters`,
    });
  }
}

function validateNumberConstraints(
  schema: JsonSchema,
  value: JsonValue | undefined,
  path: string,
  errors: ConfigValidationError[],
): void {
  if (typeof value !== 'number') return;

  if (typeof schema.minimum === 'number' && value < schema.minimum) {
    errors.push({
      field: path,
      message: `Must be >= ${schema.minimum}`,
    });
  }

  if (typeof schema.maximum === 'number' && value > schema.maximum) {
    errors.push({
      field: path,
      message: `Must be <= ${schema.maximum}`,
    });
  }
}

export interface ValidateToolConfigOptions {
  requireRequired?: boolean;
}

function validateNode(
  schema: JsonSchema,
  value: JsonValue | undefined,
  path: string,
  errors: ConfigValidationError[],
  options: ValidateToolConfigOptions,
): void {
  validateType(schema, value, path, errors);
  validateEnum(schema, value, path, errors);
  validateStringConstraints(schema, value, path, errors);
  validateNumberConstraints(schema, value, path, errors);

  if (schema.type === 'object') {
    if (
      value !== undefined &&
      (typeof value !== 'object' || value === null || Array.isArray(value))
    ) {
      return;
    }

    const objectValue = (value ?? {}) as Record<string, JsonValue>;
    const required =
      options.requireRequired === false
        ? []
        : ((schema.required as string[] | undefined) ?? []);
    for (const key of required) {
      if (!(key in objectValue)) {
        errors.push({
          field: joinPath(path, key),
          message: 'Required property is missing',
        });
      }
    }

    const properties =
      (schema.properties as Record<string, JsonSchema> | undefined) ?? {};
    for (const [key, childSchema] of Object.entries(properties)) {
      if (key in objectValue) {
        validateNode(
          childSchema,
          objectValue[key],
          joinPath(path, key),
          errors,
          options,
        );
      }
    }

    if (schema.additionalProperties === false) {
      for (const key of Object.keys(objectValue)) {
        if (!(key in properties)) {
          errors.push({
            field: joinPath(path, key),
            message: 'Additional property is not allowed',
          });
        }
      }
    } else if (
      schema.additionalProperties &&
      typeof schema.additionalProperties === 'object'
    ) {
      for (const [key, childValue] of Object.entries(objectValue)) {
        if (!(key in properties)) {
          validateNode(
            schema.additionalProperties as JsonSchema,
            childValue,
            joinPath(path, key),
            errors,
            options,
          );
        }
      }
    }
  }

  if (schema.type === 'array' && Array.isArray(value) && schema.items) {
    const itemSchema = schema.items as JsonSchema;
    value.forEach((item, index) => {
      validateNode(
        itemSchema,
        item,
        joinPath(path, String(index)),
        errors,
        options,
      );
    });
  }
}

export function validateToolConfig(
  schema: JsonSchema,
  config: JsonValue,
  options: ValidateToolConfigOptions = {},
): ConfigValidationResult {
  const errors: ConfigValidationError[] = [];
  validateNode(schema, config, '', errors, options);
  return { valid: errors.length === 0, errors };
}
