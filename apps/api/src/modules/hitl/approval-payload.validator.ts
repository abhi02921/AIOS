import Ajv2020, { type ErrorObject } from 'ajv/dist/2020';
import addFormats from 'ajv-formats';
import type { JsonObject, JsonSchema, JsonValue } from '@aios/shared';

const ajv = new Ajv2020({
  allErrors: true,
  strict: false,
});
addFormats(ajv);

export interface ApprovalPayloadValidationResult {
  valid: boolean;
  errors: Array<{ field: string; message: string }>;
}

export function validateApprovalEdit(
  schema: JsonSchema,
  payload: JsonValue,
): ApprovalPayloadValidationResult {
  const validate = ajv.compile(schema);
  const valid = validate(payload);
  return {
    valid: Boolean(valid),
    errors: (validate.errors ?? []).map(toFieldError),
  };
}

function toFieldError(error: ErrorObject): {
  field: string;
  message: string;
} {
  const params = error.params as JsonObject;
  const missingProperty =
    typeof params.missingProperty === 'string'
      ? `/${params.missingProperty}`
      : '';
  return {
    field: `${error.instancePath}${missingProperty}` || '/',
    message: error.message ?? 'is invalid',
  };
}
