import { describe, expect, it } from 'vitest';

import { readWorkerEnvironment } from '../src/environment.js';

describe('readWorkerEnvironment', () => {
  const validEnvironment = {
    APP_ENV: 'local',
    NODE_ENV: 'production',
    WEB_PORT: '3000',
    WORKER_PORT: '3001',
    AUTH_PORT: '9999',
    GOTRUE_API_PORT: '9999',
    POSTGRES_PORT_HOST: '5432',
    MAILPIT_SMTP_PORT_HOST: '1025',
    MAILPIT_UI_PORT: '8025',
    POSTGRES_HOST: 'postgres',
    POSTGRES_PORT: '5432',
    POSTGRES_DB: 'in_cash_out_local',
    POSTGRES_USER: 'in_cash_out_local',
    POSTGRES_PASSWORD: 'local-only-postgres-password',
    DATABASE_URL:
      'postgresql://in_cash_out_local:local-only-postgres-password@postgres:5432/in_cash_out_local',
    APP_DB_USER: 'app_runtime',
    APP_DB_PASSWORD: 'local-only-app-password',
    APP_DATABASE_URL:
      'postgresql://app_runtime:local-only-app-password@postgres:5432/in_cash_out_local',
    APP_WORKER_DB_USER: 'app_worker',
    APP_WORKER_DB_PASSWORD: 'local-only-worker-password',
    APP_WORKER_DATABASE_URL:
      'postgresql://app_worker:local-only-worker-password@postgres:5432/in_cash_out_local',
    API_EXTERNAL_URL: 'http://localhost:9999',
    AUTH_INTERNAL_URL: 'http://auth:9999',
    AUTH_EXTERNAL_URL: 'http://localhost:9999',
    GOTRUE_JWT_SECRET: 'local-only-jwt-secret-never-use-in-production',
    GOTRUE_JWT_AUD: 'authenticated',
    GOTRUE_JWT_DEFAULT_GROUP_NAME: 'authenticated',
    GOTRUE_JWT_ISSUER: 'http://localhost:9999/auth/v1',
    GOTRUE_JWT_ADMIN_ROLES: 'service_role',
    LOCAL_SEED_PASSWORD: 'LocalOnly-Seed-Password-2026!',
    GOTRUE_DB_DATABASE_URL:
      'postgresql://in_cash_out_local:local-only-postgres-password@postgres:5432/in_cash_out_local?search_path=auth',
    GOTRUE_SITE_URL: 'http://localhost:3000',
    GOTRUE_URI_ALLOW_LIST: 'http://localhost:3000/**',
    MAILPIT_SMTP_HOST: 'mailpit',
    MAILPIT_SMTP_PORT: '1025',
    GOTRUE_SMTP_HOST: 'mailpit',
    GOTRUE_SMTP_PORT: '1025',
  } as const;

  it('returns the validated worker port', () => {
    expect(readWorkerEnvironment(validEnvironment).WORKER_PORT).toBe(3001);
  });

  it('rejects a port with a numeric prefix and trailing garbage', () => {
    expect(() =>
      readWorkerEnvironment({ ...validEnvironment, WORKER_PORT: '3001junk' }),
    ).toThrow();
  });
});
