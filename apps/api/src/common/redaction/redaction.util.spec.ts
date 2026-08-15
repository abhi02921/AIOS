import {
  REDACTED_VALUE,
  REDACTION_MAX_CONTENT_LENGTH,
  isSensitiveKey,
  redactHeaders,
  redactSensitiveValue,
} from './redaction.util';

describe('redaction.util', () => {
  it('detects sensitive keys', () => {
    expect(isSensitiveKey('Authorization')).toBe(true);
    expect(isSensitiveKey('x-api-key')).toBe(true);
    expect(isSensitiveKey('accessToken')).toBe(true);
    expect(isSensitiveKey('workflowId')).toBe(false);
  });

  it('redacts nested sensitive values', () => {
    const redacted = redactSensitiveValue({
      workflowId: 'wf_123',
      headers: {
        authorization: 'Bearer secret',
        traceId: 'trace-1',
      },
      token: 'abc',
    });

    expect(redacted).toEqual({
      workflowId: 'wf_123',
      headers: {
        authorization: REDACTED_VALUE,
        traceId: 'trace-1',
      },
      token: REDACTED_VALUE,
    });
  });

  it('redacts request headers', () => {
    expect(
      redactHeaders({
        authorization: 'Bearer secret',
        'content-type': 'application/json',
      }),
    ).toEqual({
      authorization: REDACTED_VALUE,
      'content-type': 'application/json',
    });
  });

  it('truncates oversized string content', () => {
    const longValue = 'x'.repeat(REDACTION_MAX_CONTENT_LENGTH + 10);
    const redacted = redactSensitiveValue(longValue);

    expect(redacted.length).toBeGreaterThan(REDACTION_MAX_CONTENT_LENGTH);
    expect(redacted.endsWith('[TRUNCATED]')).toBe(true);
  });
});
