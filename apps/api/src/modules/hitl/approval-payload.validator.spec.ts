import { validateApprovalEdit } from './approval-payload.validator';

const schema = {
  type: 'object',
  properties: {
    summary: { type: 'string', minLength: 1 },
  },
  required: ['summary'],
  additionalProperties: false,
} as const;

describe('validateApprovalEdit', () => {
  it('accepts payloads matching the editable schema', () => {
    expect(validateApprovalEdit(schema, { summary: 'Approved copy' })).toEqual({
      valid: true,
      errors: [],
    });
  });

  it('returns field-level errors for invalid edits', () => {
    const result = validateApprovalEdit(schema, { unexpected: true });

    expect(result.valid).toBe(false);
    expect(result.errors).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ field: '/summary' }),
        expect.objectContaining({ field: '/' }),
      ]),
    );
  });
});
