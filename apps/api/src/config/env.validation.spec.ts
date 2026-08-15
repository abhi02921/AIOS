import 'reflect-metadata';
import { validateEnv } from './env.validation';

describe('validateEnv', () => {
  const baseEnv = {
    NODE_ENV: 'development',
    API_PORT: '3001',
    DATABASE_URL: 'postgresql://aios:aios@localhost:5432/aios',
    REDIS_URL: 'redis://localhost:6379',
  };

  it('accepts a valid environment', () => {
    const env = validateEnv(baseEnv);

    expect(env.API_PORT).toBe(3001);
    expect(env.DATABASE_URL).toBe(baseEnv.DATABASE_URL);
    expect(env.AIOS_GUARDRAIL_MAX_STEPS).toBe(50);
  });

  it('rejects missing required variables', () => {
    expect(() => validateEnv({ NODE_ENV: 'development' })).toThrow(
      /Environment validation failed/,
    );
  });

  it('rejects missing database url', () => {
    expect(() =>
      validateEnv({
        NODE_ENV: 'development',
        API_PORT: '3001',
        REDIS_URL: 'redis://localhost:6379',
      }),
    ).toThrow(/Environment validation failed/);
  });

  it('parses boolean flags', () => {
    const env = validateEnv({
      ...baseEnv,
      AIOS_ENABLE_FAKE_MODEL: 'true',
    });

    expect(env.AIOS_ENABLE_FAKE_MODEL).toBe(true);
  });

  it('parses and deduplicates a CORS origin allowlist', () => {
    const env = validateEnv({
      ...baseEnv,
      CORS_ORIGIN:
        'http://localhost:3000, http://127.0.0.1:3000,http://localhost:3000',
    });

    expect(env.CORS_ORIGIN).toEqual([
      'http://localhost:3000',
      'http://127.0.0.1:3000',
    ]);
  });

  it('rejects invalid CORS origins', () => {
    expect(() =>
      validateEnv({
        ...baseEnv,
        CORS_ORIGIN: 'http://localhost:3000,not-a-url',
      }),
    ).toThrow(/Environment validation failed/);
  });
});
