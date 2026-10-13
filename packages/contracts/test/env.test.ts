import { describe, expect, it } from 'vitest';

import { parseLocalEnvironment } from '../src/env.js';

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
  GOTRUE_SMTP_HOST: 'mailpit',
  GOTRUE_SMTP_PORT: '1025',
  MAILPIT_SMTP_HOST: 'mailpit',
  MAILPIT_SMTP_PORT: '1025',
} as const;

describe('parseLocalEnvironment', () => {
  it('parses a complete local configuration and coerces ports', () => {
    const environment = parseLocalEnvironment(validEnvironment);

    expect(environment.WEB_PORT).toBe(3000);
    expect(environment.AUTH_PORT).toBe(9999);
    expect(environment.POSTGRES_PORT).toBe(5432);
    expect(environment.AUTH_INTERNAL_URL).toBe('http://auth:9999');
    expect(environment.APP_WORKER_DATABASE_URL).toBe('postgresql://app_worker:local-only-worker-password@postgres:5432/in_cash_out_local');
  });

  it('rejects a missing required value', () => {
    const { DATABASE_URL: _missing, ...environment } = validEnvironment;

    expect(() => parseLocalEnvironment(environment)).toThrow();
  });

  it.each(['0', '65536', 'not-a-port'])('rejects invalid port %s', (port) => {
    expect(() =>
      parseLocalEnvironment({ ...validEnvironment, WORKER_PORT: port }),
    ).toThrow();
  });

  it('rejects malformed service URLs', () => {
    expect(() =>
      parseLocalEnvironment({
        ...validEnvironment,
        AUTH_INTERNAL_URL: 'auth:9999',
      }),
    ).toThrow();
  });

  it('rejects a non-local application environment', () => {
    expect(() =>
      parseLocalEnvironment({ ...validEnvironment, APP_ENV: 'production' }),
    ).toThrow();
  });

  it('rejects SMTP settings that do not point exclusively to Mailpit', () => {
    expect(() =>
      parseLocalEnvironment({
        ...validEnvironment,
        GOTRUE_SMTP_HOST: 'smtp.example.com',
      }),
    ).toThrow();
  });

  it('rejects coordinated SMTP overrides away from the local Mailpit service', () => {
    expect(() =>
      parseLocalEnvironment({
        ...validEnvironment,
        GOTRUE_SMTP_HOST: 'smtp.example.com',
        GOTRUE_SMTP_PORT: '587',
        MAILPIT_SMTP_HOST: 'smtp.example.com',
        MAILPIT_SMTP_PORT: '587',
      }),
    ).toThrow();
  });

  it('rejects a GoTrue API port that differs from the Compose topology', () => {
    expect(() =>
      parseLocalEnvironment({ ...validEnvironment, GOTRUE_API_PORT: '10000' }),
    ).toThrow();
  });

  it('rejects a GoTrue default JWT group that is not authenticated', () => {
    expect(() =>
      parseLocalEnvironment({ ...validEnvironment, GOTRUE_JWT_DEFAULT_GROUP_NAME: '' }),
    ).toThrow();
  });

  it('rejects a GoTrue JWT issuer that differs from the application issuer', () => {
    expect(() =>
      parseLocalEnvironment({ ...validEnvironment, GOTRUE_JWT_ISSUER: 'http://auth:9999/auth/v1' }),
    ).toThrow();
  });

  it('rejects a GoTrue database URL whose credentials differ from PostgreSQL', () => {
    expect(() =>
      parseLocalEnvironment({
        ...validEnvironment,
        GOTRUE_DB_DATABASE_URL:
          'postgresql://other:wrong@postgres:5432/in_cash_out_local?search_path=auth',
      }),
    ).toThrow();
  });

  it('rejects an application database URL whose credentials differ from PostgreSQL', () => {
    expect(() =>
      parseLocalEnvironment({
        ...validEnvironment,
        DATABASE_URL:
          'postgresql://other:wrong@postgres:5432/in_cash_out_local',
      }),
    ).toThrow();
  });

  it('rejects an application runtime URL with credentials outside its dedicated role', () => {
    expect(() =>
      parseLocalEnvironment({
        ...validEnvironment,
        APP_DATABASE_URL:
          'postgresql://in_cash_out_local:local-only-postgres-password@postgres:5432/in_cash_out_local',
      }),
    ).toThrow();
  });

  it('rejects a worker database URL that uses the application runtime role', () => {
    expect(() => parseLocalEnvironment({
      ...validEnvironment,
      APP_WORKER_DATABASE_URL: 'postgresql://app_runtime:local-only-app-password@postgres:5432/in_cash_out_local',
    })).toThrow();
  });

  it('rejects coordinated runtime credential changes not applied by local migrations', () => {
    expect(() =>
      parseLocalEnvironment({
        ...validEnvironment,
        APP_DB_PASSWORD: 'a-different-password',
        APP_DATABASE_URL:
          'postgresql://app_runtime:a-different-password@postgres:5432/in_cash_out_local',
      }),
    ).toThrow();
  });
});
