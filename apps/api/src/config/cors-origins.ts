export const DEFAULT_CORS_ORIGINS = [
  'http://localhost:3000',
  'http://127.0.0.1:3000',
] as const;
export const CORS_ORIGIN_PATTERN = /^https?:\/\/[^/?#]+$/i;

export function splitCorsOrigins(value: string): string[] {
  return [...new Set(value.split(',').map((origin) => origin.trim()))].filter(
    Boolean,
  );
}

export function resolveCorsOrigins(
  value?: string | readonly string[],
): string[] {
  const origins =
    value === undefined
      ? []
      : typeof value === 'string'
        ? splitCorsOrigins(value)
        : [...value];

  return origins.length > 0 ? origins : [...DEFAULT_CORS_ORIGINS];
}
