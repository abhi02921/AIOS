export const REDACTED_VALUE = '[REDACTED]' as const;
export const REDACTION_TRUNCATED_SUFFIX = '[TRUNCATED]' as const;

export const REDACTION_MAX_CONTENT_LENGTH = 4096;

const SENSITIVE_KEY_PATTERN =
  /^(authorization|x-api-key|api[_-]?key|password|secret|token|access[_-]?token|refresh[_-]?token|cookie|set-cookie)$/i;

export function isSensitiveKey(key: string): boolean {
  return SENSITIVE_KEY_PATTERN.test(key.trim());
}

export function redactSensitiveValue<T>(value: T): T {
  return redactValue(value) as T;
}

function redactValue(value: unknown): unknown {
  if (value === null || value === undefined) {
    return value;
  }

  if (typeof value === 'string') {
    return truncateContent(value);
  }

  if (Array.isArray(value)) {
    return value.map((item) => redactValue(item));
  }

  if (typeof value !== 'object') {
    return value;
  }

  const record = value as Record<string, unknown>;
  const redacted: Record<string, unknown> = {};

  for (const [key, nestedValue] of Object.entries(record)) {
    if (isSensitiveKey(key)) {
      redacted[key] = REDACTED_VALUE;
      continue;
    }

    redacted[key] = redactValue(nestedValue);
  }

  return redacted;
}

export function redactHeaders(
  headers: Record<string, string | string[] | undefined>,
): Record<string, string | string[] | undefined> {
  const redacted: Record<string, string | string[] | undefined> = {};

  for (const [key, value] of Object.entries(headers)) {
    redacted[key] = isSensitiveKey(key) ? REDACTED_VALUE : value;
  }

  return redacted;
}

function truncateContent(value: string): string {
  if (value.length <= REDACTION_MAX_CONTENT_LENGTH) {
    return value;
  }

  return `${value.slice(0, REDACTION_MAX_CONTENT_LENGTH)}${REDACTION_TRUNCATED_SUFFIX}`;
}
