import { createHmac } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { resolve } from 'node:path';

import { Client } from 'pg';

export const LOCAL_SEED_HOUSEHOLDS = [
  {
    id: '00000000-0000-4000-8000-000000000001',
    key: 'shared',
    name: 'Sample Shared Household',
  },
  {
    id: '00000000-0000-4000-8000-000000000002',
    key: 'separate',
    name: 'Sample Separate Household',
  },
] as const;

export const LOCAL_SEED_IDENTITIES = [
  {
    email: 'he@local.example.invalid',
    householdKey: 'shared',
    key: 'he',
    label: 'He',
    role: 'administrator',
  },
  {
    email: 'she@local.example.invalid',
    householdKey: 'shared',
    key: 'she',
    label: 'She',
    role: 'member',
  },
  {
    email: 'other@local.example.invalid',
    householdKey: 'separate',
    key: 'other',
    label: 'Other sample user',
    role: 'administrator',
  },
] as const;

const LOCAL_SEED_ACCOUNTS = [
  {
    id: '30000000-0000-4000-8000-000000000001',
    householdKey: 'shared',
    name: 'Sample Checking Account',
    type: 'checking',
  },
  {
    id: '30000000-0000-4000-8000-000000000002',
    householdKey: 'separate',
    name: 'Sample Separate Account',
    type: 'checking',
  },
] as const;

const LOCAL_SEED_CATEGORIES = [
  {
    id: '40000000-0000-4000-8000-000000000001',
    householdKey: 'shared',
    name: 'Sample Income Category',
    type: 'income',
  },
  {
    id: '40000000-0000-4000-8000-000000000002',
    householdKey: 'shared',
    name: 'Sample Expense Category',
    type: 'expense',
  },
  {
    id: '40000000-0000-4000-8000-000000000003',
    householdKey: 'separate',
    name: 'Sample Separate Category',
    type: 'expense',
  },
] as const;

const LOCAL_SEED_TRANSACTIONS = [
  {
    id: '10000000-0000-4000-8000-000000000001',
    accountId: '30000000-0000-4000-8000-000000000001',
    amountCents: 250_000,
    categoryId: '40000000-0000-4000-8000-000000000001',
    householdKey: 'shared',
    description: 'Sample realized income',
    dueDate: '2026-01-05',
    settledAt: '2026-01-05T12:00:00.000Z',
    status: 'paid',
    responsibleParty: 'he',
    type: 'income',
  },
  {
    id: '10000000-0000-4000-8000-000000000002',
    accountId: '30000000-0000-4000-8000-000000000001',
    amountCents: 12_000,
    categoryId: '40000000-0000-4000-8000-000000000002',
    householdKey: 'shared',
    description: 'Sample pending expense',
    dueDate: '2026-01-20',
    settledAt: null,
    status: 'pending',
    responsibleParty: 'shared',
    type: 'expense',
  },
  {
    id: '20000000-0000-4000-8000-000000000001',
    accountId: '30000000-0000-4000-8000-000000000002',
    amountCents: 8_500,
    categoryId: '40000000-0000-4000-8000-000000000003',
    householdKey: 'separate',
    description: 'Sample isolated expense',
    dueDate: '2026-01-22',
    settledAt: null,
    status: 'pending',
    responsibleParty: 'shared',
    type: 'expense',
  },
] as const;

export interface SeedOptions {
  readonly applicationDatabaseUrl: string;
  readonly authUrl: string;
  readonly databaseUrl: string;
  readonly jwtSecret: string;
  readonly password: string;
  readonly fetcher?: typeof fetch;
}

export interface SeedResult {
  readonly households: number;
  readonly userIds: Readonly<Record<string, string>>;
  readonly users: number;
}

interface AuthUser {
  readonly email: string;
  readonly id: string;
}

function base64Url(value: string | Buffer): string {
  return Buffer.from(value).toString('base64url');
}

export function createServiceRoleToken(
  jwtSecret: string,
  nowSeconds = Math.floor(Date.now() / 1_000),
): string {
  const header = base64Url(JSON.stringify({ alg: 'HS256', typ: 'JWT' }));
  const payload = base64Url(
    JSON.stringify({
      aud: 'authenticated',
      exp: nowSeconds + 300,
      iat: nowSeconds,
      iss: 'supabase',
      role: 'service_role',
      sub: '00000000-0000-4000-8000-000000000000',
    }),
  );
  const message = `${header}.${payload}`;
  const signature = createHmac('sha256', jwtSecret).update(message).digest('base64url');
  return `${message}.${signature}`;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

function parseAuthUsers(value: unknown): readonly AuthUser[] {
  const rawUsers = Array.isArray(value)
    ? value
    : isRecord(value) && Array.isArray(value['users'])
      ? value['users']
      : undefined;

  if (rawUsers === undefined) {
    throw new Error('GoTrue returned an invalid user list');
  }

  return rawUsers.flatMap((rawUser) => {
    if (
      !isRecord(rawUser) ||
      typeof rawUser['id'] !== 'string' ||
      typeof rawUser['email'] !== 'string'
    ) {
      return [];
    }
    return [{ id: rawUser['id'], email: rawUser['email'].toLowerCase() }];
  });
}

async function requestGoTrue<T>(
  fetcher: typeof fetch,
  url: URL,
  token: string,
  init?: RequestInit,
): Promise<T> {
  const response = await fetcher(url, {
    ...init,
    headers: {
      authorization: `Bearer ${token}`,
      'content-type': 'application/json',
      ...init?.headers,
    },
  });
  if (!response.ok) {
    throw new Error(`GoTrue admin request failed with status ${response.status}`);
  }
  return (await response.json()) as T;
}

async function findExistingUsers(
  fetcher: typeof fetch,
  authUrl: string,
  token: string,
): Promise<ReadonlyMap<string, string>> {
  const users = new Map<string, string>();
  const pageSize = 100;

  for (let page = 1; page <= 100; page += 1) {
    const url = new URL('/admin/users', authUrl);
    url.searchParams.set('page', String(page));
    url.searchParams.set('per_page', String(pageSize));
    const pageUsers = parseAuthUsers(await requestGoTrue<unknown>(fetcher, url, token));
    for (const user of pageUsers) {
      users.set(user.email, user.id);
    }
    if (pageUsers.length < pageSize) {
      return users;
    }
  }

  throw new Error('GoTrue user pagination exceeded the local seed safety limit');
}

async function ensureSeedUsers(options: SeedOptions): Promise<Readonly<Record<string, string>>> {
  const fetcher = options.fetcher ?? fetch;
  const token = createServiceRoleToken(options.jwtSecret);
  const userIds = new Map(await findExistingUsers(fetcher, options.authUrl, token));

  for (const identity of LOCAL_SEED_IDENTITIES) {
    const existingUserId = userIds.get(identity.email);
    if (existingUserId !== undefined) {
      await requestGoTrue(
        fetcher,
        new URL(`/admin/users/${existingUserId}`, options.authUrl),
        token,
        { method: 'PUT', body: JSON.stringify({ role: 'authenticated' }) },
      );
      continue;
    }

    const createdUser = await requestGoTrue<unknown>(
      fetcher,
      new URL('/admin/users', options.authUrl),
      token,
      {
        method: 'POST',
        body: JSON.stringify({
          email: identity.email,
          email_confirm: true,
          password: options.password,
          role: 'authenticated',
          user_metadata: { display_name: `Sample ${identity.label}` },
        }),
      },
    );
    if (!isRecord(createdUser) || typeof createdUser['id'] !== 'string') {
      throw new Error('GoTrue returned an invalid created user');
    }
    userIds.set(identity.email, createdUser['id']);
  }

  return Object.fromEntries(
    LOCAL_SEED_IDENTITIES.map((identity) => {
      const userId = userIds.get(identity.email);
      if (userId === undefined) {
        throw new Error(`GoTrue user mapping is missing for ${identity.email}`);
      }
      return [identity.email, userId];
    }),
  );
}

async function upsertIdentityData(
  databaseUrl: string,
  userIds: Readonly<Record<string, string>>,
): Promise<void> {
  const client = new Client({ connectionString: databaseUrl });
  await client.connect();
  try {
    for (const household of LOCAL_SEED_HOUSEHOLDS) {
      await client.query(
        `INSERT INTO households (id, name, currency, timezone)
         VALUES ($1, $2, 'BRL', 'America/Sao_Paulo')
         ON CONFLICT (id) DO UPDATE SET
           name = EXCLUDED.name,
           currency = EXCLUDED.currency,
           timezone = EXCLUDED.timezone,
           deleted_at = NULL
         WHERE (households.name, households.currency, households.timezone, households.deleted_at)
           IS DISTINCT FROM (EXCLUDED.name, EXCLUDED.currency, EXCLUDED.timezone, NULL::timestamptz)`,
        [household.id, household.name],
      );
    }

    for (const identity of LOCAL_SEED_IDENTITIES) {
      const household = LOCAL_SEED_HOUSEHOLDS.find(
        (entry) => entry.key === identity.householdKey,
      );
      const userId = userIds[identity.email];
      if (household === undefined || userId === undefined) {
        throw new Error(`Seed identity mapping is incomplete for ${identity.email}`);
      }

      await client.query(
        `INSERT INTO household_members (household_id, user_id, role, status, personal_label)
         VALUES ($1, $2, $3, 'active', $4)
         ON CONFLICT (household_id, user_id) DO UPDATE SET
           role = EXCLUDED.role,
           status = EXCLUDED.status,
           personal_label = EXCLUDED.personal_label
         WHERE (household_members.role, household_members.status, household_members.personal_label)
           IS DISTINCT FROM (EXCLUDED.role, EXCLUDED.status, EXCLUDED.personal_label)`,
        [household.id, userId, identity.role, identity.label],
      );
    }
  } finally {
    await client.end();
  }
}

async function upsertFinancialData(
  databaseUrl: string,
  userIds: Readonly<Record<string, string>>,
): Promise<void> {
  const client = new Client({ connectionString: databaseUrl });
  await client.connect();

  try {
    for (const household of LOCAL_SEED_HOUSEHOLDS) {
      const administrator = LOCAL_SEED_IDENTITIES.find(
        (identity) =>
          identity.householdKey === household.key && identity.role === 'administrator',
      );
      const actorId = administrator === undefined ? undefined : userIds[administrator.email];
      if (actorId === undefined) {
        throw new Error(`Administrator mapping is missing for ${household.key}`);
      }

      await client.query('BEGIN');
      try {
        await client.query('SET LOCAL ROLE app_authenticated');
        await client.query("SELECT set_config('request.jwt.claim.sub', $1, true)", [actorId]);

        for (const account of LOCAL_SEED_ACCOUNTS.filter(
          (entry) => entry.householdKey === household.key,
        )) {
          const existingAccount = await client.query<{ readonly id: string }>(
            'SELECT id FROM accounts WHERE household_id = $1 AND id = $2 FOR UPDATE',
            [household.id, account.id],
          );
          await client.query(
            `INSERT INTO accounts (id, household_id, name, type, opening_balance_cents, balance_class, active)
             VALUES ($1, $2, $3, $4, 0, 'asset', true)
             ON CONFLICT (id) DO UPDATE SET
               name = EXCLUDED.name,
               type = EXCLUDED.type,
               opening_balance_cents = EXCLUDED.opening_balance_cents,
               active = EXCLUDED.active,
               deleted_at = NULL
             WHERE (accounts.household_id, accounts.name, accounts.type, accounts.opening_balance_cents, accounts.active, accounts.deleted_at)
               IS DISTINCT FROM (EXCLUDED.household_id, EXCLUDED.name, EXCLUDED.type, EXCLUDED.opening_balance_cents, EXCLUDED.active, NULL::timestamptz)`,
            [account.id, household.id, account.name, account.type],
          );
          if (existingAccount.rows.length === 0) {
            await client.query(
              `INSERT INTO account_opening_snapshots
                (household_id, account_id, balance_cents, as_of_date, actor_user_id)
               VALUES ($1, $2, 0, DATE '2025-12-31', $3)`,
              [household.id, account.id, actorId],
            );
          }
        }

        for (const category of LOCAL_SEED_CATEGORIES.filter(
          (entry) => entry.householdKey === household.key,
        )) {
          await client.query(
            `INSERT INTO categories (id, household_id, name, type)
             VALUES ($1, $2, $3, $4)
             ON CONFLICT (id) DO UPDATE SET
               name = EXCLUDED.name,
               type = EXCLUDED.type,
               deleted_at = NULL
             WHERE (categories.household_id, categories.name, categories.type, categories.deleted_at)
               IS DISTINCT FROM (EXCLUDED.household_id, EXCLUDED.name, EXCLUDED.type, NULL::timestamptz)`,
            [category.id, household.id, category.name, category.type],
          );
        }

        for (const transaction of LOCAL_SEED_TRANSACTIONS.filter(
          (entry) => entry.householdKey === household.key,
        )) {
          await client.query(
            `INSERT INTO transactions (
               id, household_id, type, description, amount_cents, accounting_period,
               due_date, settled_at, status, responsible_party, account_id, category_id
             ) VALUES ($1, $2, $3, $4, $5, DATE '2026-01-01', $6, $7, $8, $9, $10, $11)
             ON CONFLICT (id) DO UPDATE SET
               type = EXCLUDED.type,
               description = EXCLUDED.description,
               amount_cents = EXCLUDED.amount_cents,
               accounting_period = EXCLUDED.accounting_period,
               due_date = EXCLUDED.due_date,
               settled_at = EXCLUDED.settled_at,
               status = EXCLUDED.status,
               responsible_party = EXCLUDED.responsible_party,
               account_id = EXCLUDED.account_id,
               category_id = EXCLUDED.category_id,
               deleted_at = NULL
             WHERE (
               transactions.household_id, transactions.type, transactions.description,
               transactions.amount_cents, transactions.accounting_period, transactions.due_date,
               transactions.settled_at, transactions.status, transactions.responsible_party,
               transactions.account_id, transactions.category_id, transactions.deleted_at
             ) IS DISTINCT FROM (
               EXCLUDED.household_id, EXCLUDED.type, EXCLUDED.description,
               EXCLUDED.amount_cents, EXCLUDED.accounting_period, EXCLUDED.due_date,
               EXCLUDED.settled_at, EXCLUDED.status, EXCLUDED.responsible_party,
               EXCLUDED.account_id, EXCLUDED.category_id, NULL::timestamptz
             )`,
            [
              transaction.id,
              household.id,
              transaction.type,
              transaction.description,
              transaction.amountCents,
              transaction.dueDate,
              transaction.settledAt,
              transaction.status,
              transaction.responsibleParty,
              transaction.accountId,
              transaction.categoryId,
            ],
          );
        }

        await client.query('COMMIT');
      } catch (error: unknown) {
        await client.query('ROLLBACK');
        throw error;
      }
    }
  } finally {
    await client.end();
  }
}

export async function runSeed(options: SeedOptions): Promise<SeedResult> {
  const userIds = await ensureSeedUsers(options);
  await upsertIdentityData(options.databaseUrl, userIds);
  await upsertFinancialData(options.applicationDatabaseUrl, userIds);
  return {
    households: LOCAL_SEED_HOUSEHOLDS.length,
    userIds,
    users: LOCAL_SEED_IDENTITIES.length,
  };
}

async function main(): Promise<void> {
  const requiredEnvironment = {
    applicationDatabaseUrl: process.env['APP_DATABASE_URL'],
    authUrl: process.env['AUTH_INTERNAL_URL'],
    databaseUrl: process.env['DATABASE_URL'],
    jwtSecret: process.env['GOTRUE_JWT_SECRET'],
    password: process.env['LOCAL_SEED_PASSWORD'],
  };
  if (Object.values(requiredEnvironment).some((value) => value === undefined || value.length === 0)) {
    throw new Error('Local seed environment is incomplete');
  }

  const result = await runSeed(requiredEnvironment as SeedOptions);
  console.info(
    JSON.stringify({
      event: 'local_seed_complete',
      households: result.households,
      users: result.users,
    }),
  );
}

const entrypoint = process.argv[1];
if (
  entrypoint !== undefined &&
  fileURLToPath(import.meta.url) === resolve(entrypoint)
) {
  await main();
}
