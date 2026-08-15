import 'reflect-metadata';
import { buildAppConfiguration } from './configuration.factory';
import { validateEnv } from './env.validation';

describe('buildAppConfiguration', () => {
  it('maps validated env values into nested configuration', () => {
    const env = validateEnv({
      NODE_ENV: 'development',
      API_PORT: '3001',
      DATABASE_URL: 'postgresql://aios:aios@localhost:5432/aios',
      REDIS_URL: 'redis://localhost:6379',
      LEASE_TTL_MS: '45000',
    });

    expect(buildAppConfiguration(env)).toEqual(
      expect.objectContaining({
        port: 3001,
        database: { url: env.DATABASE_URL },
        redis: { url: env.REDIS_URL },
        cors: {
          origins: ['http://localhost:3000', 'http://127.0.0.1:3000'],
        },
        lease: {
          ttlMs: 45000,
          heartbeatIntervalMs: 10_000,
        },
      }),
    );
  });

  it('uses the validated CORS origin allowlist', () => {
    const env = validateEnv({
      NODE_ENV: 'production',
      API_PORT: '3001',
      DATABASE_URL: 'postgresql://aios:aios@localhost:5432/aios',
      REDIS_URL: 'redis://localhost:6379',
      CORS_ORIGIN: 'https://app.example.com,https://review.example.com',
    });

    expect(buildAppConfiguration(env).cors.origins).toEqual([
      'https://app.example.com',
      'https://review.example.com',
    ]);
  });
});
