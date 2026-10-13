import { z } from 'zod';

const portSchema = z.coerce.number().int().min(1).max(65_535);
const gotrueApiPortSchema = portSchema.refine((value) => value === 9_999, {
  message: 'GoTrue API port must match the local Compose topology',
});
const mailpitSmtpPortSchema = portSchema.refine((value) => value === 1_025, {
  message: 'SMTP port must use the local Mailpit service',
});
const httpUrlSchema = z
  .string()
  .url()
  .refine((value) => value.startsWith('http://') || value.startsWith('https://'));

function usesConfiguredPostgres(
  value: string,
  environment: {
    readonly POSTGRES_DB: string;
    readonly POSTGRES_HOST: string;
    readonly POSTGRES_PASSWORD: string;
    readonly POSTGRES_PORT: number;
    readonly POSTGRES_USER: string;
  },
): boolean {
  const database = new URL(value);
  return (
    decodeURIComponent(database.username) === environment.POSTGRES_USER &&
    decodeURIComponent(database.password) === environment.POSTGRES_PASSWORD &&
    database.hostname === environment.POSTGRES_HOST &&
    Number(database.port) === environment.POSTGRES_PORT &&
    database.pathname === `/${environment.POSTGRES_DB}`
  );
}

function usesConfiguredApplicationPostgres(
  value: string,
  environment: {
    readonly APP_DB_PASSWORD: string;
    readonly APP_DB_USER: string;
    readonly POSTGRES_DB: string;
    readonly POSTGRES_HOST: string;
    readonly POSTGRES_PORT: number;
  },
): boolean {
  const database = new URL(value);
  return (
    decodeURIComponent(database.username) === environment.APP_DB_USER &&
    decodeURIComponent(database.password) === environment.APP_DB_PASSWORD &&
    database.hostname === environment.POSTGRES_HOST &&
    Number(database.port) === environment.POSTGRES_PORT &&
    database.pathname === `/${environment.POSTGRES_DB}`
  );
}

function usesConfiguredWorkerPostgres(
  value: string,
  environment: {
    readonly APP_WORKER_DB_PASSWORD: string;
    readonly APP_WORKER_DB_USER: string;
    readonly POSTGRES_DB: string;
    readonly POSTGRES_HOST: string;
    readonly POSTGRES_PORT: number;
  },
): boolean {
  const database = new URL(value);
  return (
    decodeURIComponent(database.username) === environment.APP_WORKER_DB_USER &&
    decodeURIComponent(database.password) === environment.APP_WORKER_DB_PASSWORD &&
    database.hostname === environment.POSTGRES_HOST &&
    Number(database.port) === environment.POSTGRES_PORT &&
    database.pathname === `/${environment.POSTGRES_DB}`
  );
}

export const localEnvironmentSchema = z
  .object({
    APP_ENV: z.literal('local'),
    NODE_ENV: z.enum(['development', 'test', 'production']),
    WEB_PORT: portSchema,
    WORKER_PORT: portSchema,
    AUTH_PORT: portSchema,
    GOTRUE_API_PORT: gotrueApiPortSchema,
    POSTGRES_PORT_HOST: portSchema,
    MAILPIT_SMTP_PORT_HOST: portSchema,
    MAILPIT_UI_PORT: portSchema,
    POSTGRES_HOST: z.string().min(1),
    POSTGRES_PORT: portSchema,
    POSTGRES_DB: z.string().min(1),
    POSTGRES_USER: z.string().min(1),
    POSTGRES_PASSWORD: z.string().min(1),
    DATABASE_URL: z.string().url().startsWith('postgresql://'),
    APP_DB_USER: z.literal('app_runtime'),
    APP_DB_PASSWORD: z.literal('local-only-app-password'),
    APP_DATABASE_URL: z.string().url().startsWith('postgresql://'),
    APP_WORKER_DB_USER: z.literal('app_worker'),
    APP_WORKER_DB_PASSWORD: z.literal('local-only-worker-password'),
    APP_WORKER_DATABASE_URL: z.string().url().startsWith('postgresql://'),
    API_EXTERNAL_URL: httpUrlSchema,
    AUTH_INTERNAL_URL: httpUrlSchema,
    AUTH_EXTERNAL_URL: httpUrlSchema,
    GOTRUE_JWT_SECRET: z.string().min(32),
    GOTRUE_JWT_AUD: z.string().min(1),
    GOTRUE_JWT_DEFAULT_GROUP_NAME: z.literal('authenticated'),
    GOTRUE_JWT_ISSUER: httpUrlSchema,
    GOTRUE_JWT_ADMIN_ROLES: z.literal('service_role'),
    LOCAL_SEED_PASSWORD: z.string().min(12),
    GOTRUE_DB_DATABASE_URL: z.string().url().startsWith('postgresql://'),
    GOTRUE_SITE_URL: httpUrlSchema,
    GOTRUE_URI_ALLOW_LIST: z.string().min(1),
    GOTRUE_SMTP_HOST: z.literal('mailpit'),
    GOTRUE_SMTP_PORT: mailpitSmtpPortSchema,
    MAILPIT_SMTP_HOST: z.literal('mailpit'),
    MAILPIT_SMTP_PORT: mailpitSmtpPortSchema,
  })
  .superRefine((environment, context) => {
    if (environment.API_EXTERNAL_URL !== environment.AUTH_EXTERNAL_URL) {
      context.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'GoTrue external URL must match the configured browser authentication URL',
        path: ['API_EXTERNAL_URL'],
      });
    }

    if (environment.GOTRUE_JWT_ISSUER !== `${environment.API_EXTERNAL_URL.replace(/\/$/, '')}/auth/v1`) {
      context.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'GoTrue JWT issuer must match the application authentication issuer',
        path: ['GOTRUE_JWT_ISSUER'],
      });
    }

    if (!usesConfiguredPostgres(environment.GOTRUE_DB_DATABASE_URL, environment)) {
      context.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'GoTrue database URL must use the configured local PostgreSQL',
        path: ['GOTRUE_DB_DATABASE_URL'],
      });
    }

    if (!usesConfiguredPostgres(environment.DATABASE_URL, environment)) {
      context.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'Application database URL must use the configured local PostgreSQL',
        path: ['DATABASE_URL'],
      });
    }

    if (!usesConfiguredApplicationPostgres(environment.APP_DATABASE_URL, environment)) {
      context.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'Application runtime URL must use the configured local application role',
        path: ['APP_DATABASE_URL'],
      });
    }

    if (!usesConfiguredWorkerPostgres(environment.APP_WORKER_DATABASE_URL, environment)) {
      context.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'Worker database URL must use the configured local worker role',
        path: ['APP_WORKER_DATABASE_URL'],
      });
    }
  })
  .readonly();

export type LocalEnvironment = z.infer<typeof localEnvironmentSchema>;

export function parseLocalEnvironment(input: unknown): LocalEnvironment {
  return localEnvironmentSchema.parse(input);
}
