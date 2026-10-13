import { randomUUID } from 'node:crypto';

import { Client } from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { runMigrations } from '../src/migrate.js';

const databaseUrl = process.env['DATABASE_URL'];

if (databaseUrl === undefined) {
  throw new Error('DATABASE_URL is required for RLS integration tests');
}

const databaseName = `rls_test_${randomUUID().replaceAll('-', '')}`;
const testDatabaseUrl = new URL(databaseUrl);
testDatabaseUrl.pathname = `/${databaseName}`;
const adminClient = new Client({ connectionString: databaseUrl });
const client = new Client({ connectionString: testDatabaseUrl.toString() });
const applicationDatabaseUrl = new URL(testDatabaseUrl);
applicationDatabaseUrl.username = 'app_runtime';
applicationDatabaseUrl.password = 'local-only-app-password';
const runtimeClient = new Client({ connectionString: applicationDatabaseUrl.toString() });

function quoteIdentifier(identifier: string): string {
  return `"${identifier.replaceAll('"', '""')}"`;
}

async function asUser<T>(userId: string, operation: () => Promise<T>): Promise<T> {
  await runtimeClient.query('BEGIN');
  try {
    await runtimeClient.query('SET LOCAL ROLE app_authenticated');
    await runtimeClient.query("SELECT set_config('request.jwt.claim.sub', $1, true)", [userId]);
    const result = await operation();
    await runtimeClient.query('COMMIT');
    return result;
  } catch (error: unknown) {
    await runtimeClient.query('ROLLBACK');
    throw error;
  }
}

beforeAll(async () => {
  await adminClient.connect();
  await adminClient.query(`CREATE DATABASE ${quoteIdentifier(databaseName)}`);
  await runMigrations({
    databaseUrl: testDatabaseUrl.toString(),
    migrationsDirectory: new URL('../migrations/', import.meta.url).pathname,
  });
  await client.connect();
  await runtimeClient.connect();
});

afterAll(async () => {
  await client.end();
  await runtimeClient.end();
  await adminClient.query(
    `DROP DATABASE IF EXISTS ${quoteIdentifier(databaseName)} WITH (FORCE)`,
  );
  await adminClient.end();
});

describe('row-level security', () => {
  it('scopes account opening reads and confirmations to active household roles', async () => {
    const householdId = randomUUID();
    const otherHouseholdId = randomUUID();
    const administratorId = randomUUID();
    const memberId = randomUUID();
    const revokedId = randomUUID();
    const otherAdministratorId = randomUUID();
    await client.query('INSERT INTO households (id, name) VALUES ($1, $2), ($3, $4)', [householdId, 'Opening RLS household', otherHouseholdId, 'Other opening household']);
    await client.query(
      "INSERT INTO household_members (household_id, user_id, role, status) VALUES ($1, $2, 'administrator', 'active'), ($1, $3, 'member', 'active'), ($1, $4, 'administrator', 'revoked'), ($5, $6, 'administrator', 'active')",
      [householdId, administratorId, memberId, revokedId, otherHouseholdId, otherAdministratorId],
    );
    const account = await client.query<{ readonly id: string }>(
      "INSERT INTO accounts (household_id, name, type, balance_class) VALUES ($1, 'Opening RLS account', 'checking', 'asset') RETURNING id",
      [householdId],
    );
    const accountId = account.rows[0]!.id;
    const openingSql = "INSERT INTO account_opening_snapshots (household_id, account_id, balance_cents, as_of_date, actor_user_id) VALUES ($1, $2, 100, DATE '2026-09-28', $3)";
    await expect(asUser(memberId, () => runtimeClient.query(openingSql, [householdId, accountId, memberId]))).rejects.toMatchObject({ code: '42501' });
    await expect(asUser(revokedId, () => runtimeClient.query(openingSql, [householdId, accountId, revokedId]))).rejects.toMatchObject({ code: '42501' });
    await expect(asUser(otherAdministratorId, () => runtimeClient.query(openingSql, [householdId, accountId, otherAdministratorId]))).rejects.toMatchObject({ code: '42501' });
    await expect(asUser(administratorId, () => runtimeClient.query(openingSql, [householdId, accountId, otherAdministratorId]))).rejects.toMatchObject({ code: '42501' });
    await expect(asUser(administratorId, () => runtimeClient.query(openingSql, [householdId, accountId, administratorId]))).resolves.toMatchObject({ rowCount: 1 });
    const memberRead = await asUser(memberId, () => runtimeClient.query('SELECT account_id FROM account_opening_snapshots'));
    expect(memberRead.rows).toEqual([{ account_id: accountId }]);
    for (const userId of [revokedId, otherAdministratorId]) {
      const hidden = await asUser(userId, () => runtimeClient.query('SELECT account_id FROM account_opening_snapshots'));
      expect(hidden.rows).toHaveLength(0);
    }
    await expect(asUser(administratorId, () => runtimeClient.query('UPDATE account_opening_snapshots SET balance_cents = 200 WHERE account_id = $1', [accountId]))).rejects.toMatchObject({ code: '42501' });
  });

  it('isolates active members and prevents cross-household reads and writes', async () => {
    const householdOne = randomUUID();
    const householdTwo = randomUUID();
    const userOne = randomUUID();
    const userTwo = randomUUID();
    await client.query('INSERT INTO households (id, name) VALUES ($1, $2), ($3, $4)', [
      householdOne,
      'Sample household one',
      householdTwo,
      'Sample household two',
    ]);
    await client.query(
      "INSERT INTO household_members (household_id, user_id, role) VALUES ($1, $2, 'member'), ($3, $4, 'administrator')",
      [householdOne, userOne, householdTwo, userTwo],
    );
    await client.query(
      `INSERT INTO transactions
        (household_id, type, description, amount_cents, accounting_period, status, responsible_party)
       VALUES ($1, 'income', 'Visible sample income', 100, DATE '2026-01-01', 'pending', 'shared'),
              ($2, 'income', 'Private other household income', 200, DATE '2026-01-01', 'pending', 'shared')`,
      [householdOne, householdTwo],
    );
    await client.query(
      `INSERT INTO recurrence_rules
        (household_id, description, transaction_type, amount_cents, responsible_party,
         interval_unit, interval_count, start_date)
       VALUES ($1, 'Visible recurrence', 'expense', 100, 'shared', 'month', 1, DATE '2026-01-01'),
              ($2, 'Private recurrence', 'expense', 200, 'shared', 'month', 1, DATE '2026-01-01')`,
      [householdOne, householdTwo],
    );

    const visible = await asUser(userOne, () =>
      runtimeClient.query<{ readonly description: string }>(
        'SELECT description FROM transactions ORDER BY description',
      ),
    );
    expect(visible.rows.map((row) => row.description)).toEqual([
      'Visible sample income',
    ]);

    const visibleRules = await asUser(userOne, () =>
      runtimeClient.query<{ readonly description: string }>(
        'SELECT description FROM recurrence_rules ORDER BY description',
      ),
    );
    expect(visibleRules.rows.map((row) => row.description)).toEqual([
      'Visible recurrence',
    ]);

    await expect(
      asUser(userOne, () =>
        runtimeClient.query(
          `INSERT INTO transactions
            (household_id, type, description, amount_cents, accounting_period, status, responsible_party)
           VALUES ($1, 'expense', 'Forbidden sample expense', 100, DATE '2026-01-01', 'pending', 'shared')`,
          [householdTwo],
        ),
      ),
    ).rejects.toMatchObject({ code: '42501' });
  });

  it('allows members to create transactions but restricts account changes to administrators', async () => {
    const householdId = randomUUID();
    const memberId = randomUUID();
    const administratorId = randomUUID();
    const accountId = randomUUID();
    await client.query('INSERT INTO households (id, name) VALUES ($1, $2)', [
      householdId,
      'Role test household',
    ]);
    await client.query(
      "INSERT INTO household_members (household_id, user_id, role) VALUES ($1, $2, 'member'), ($1, $3, 'administrator')",
      [householdId, memberId, administratorId],
    );
    await client.query(
      'INSERT INTO accounts (id, household_id, name, type) VALUES ($1, $2, $3, $4)',
      [accountId, householdId, 'Sample account', 'checking'],
    );

    await expect(
      asUser(memberId, () =>
        runtimeClient.query(
          `INSERT INTO transactions
            (household_id, type, description, amount_cents, accounting_period, status, responsible_party)
           VALUES ($1, 'expense', 'Member transaction', 100, DATE '2026-01-01', 'pending', 'shared')`,
          [householdId],
        ),
      ),
    ).resolves.toMatchObject({ rowCount: 1 });

    await expect(
      asUser(memberId, () =>
        runtimeClient.query("UPDATE accounts SET name = 'Member edit' WHERE id = $1", [accountId]),
      ),
    ).resolves.toMatchObject({ rowCount: 0 });

    await expect(
      asUser(administratorId, () =>
        runtimeClient.query("UPDATE accounts SET name = 'Administrator edit' WHERE id = $1", [accountId]),
      ),
    ).resolves.toMatchObject({ rowCount: 1 });
  });

  it('forces row-level security on every business table', async () => {
    const result = await client.query<{ readonly table_name: string }>(
      `SELECT c.relname AS table_name
       FROM pg_class c
       JOIN pg_namespace n ON n.oid = c.relnamespace
       WHERE n.nspname = 'public'
         AND c.relkind = 'r'
         AND c.relname IN ('households', 'household_members', 'accounts', 'account_opening_snapshots', 'categories', 'transactions', 'audit_events', 'idempotency_keys', 'recurrence_rules', 'recurrence_occurrences', 'food_budgets', 'food_budget_alerts', 'food_budget_sources')
         AND c.relrowsecurity AND c.relforcerowsecurity`,
    );
    expect(result.rows.map((row) => row.table_name).sort()).toEqual([
      'account_opening_snapshots',
      'accounts',
      'audit_events',
      'categories',
      'food_budget_alerts',
      'food_budgets',
      'food_budget_sources',
      'household_members',
      'households',
      'idempotency_keys',
      'recurrence_occurrences',
      'recurrence_rules',
      'transactions',
    ]);
  });

  it('keeps the runtime login non-superuser and unable to bypass RLS', async () => {
    const result = await client.query<{
      readonly can_bypass_rls: boolean;
      readonly can_login: boolean;
      readonly is_superuser: boolean;
    }>(
      `SELECT rolbypassrls AS can_bypass_rls, rolcanlogin AS can_login, rolsuper AS is_superuser
       FROM pg_roles WHERE rolname = 'app_runtime'`,
    );

    expect(result.rows[0]).toEqual({
      can_bypass_rls: false,
      can_login: true,
      is_superuser: false,
    });

    const owners = await client.query<{ readonly table_name: string }>(
      `SELECT tablename AS table_name
       FROM pg_tables
       WHERE schemaname = 'public'
         AND tablename IN ('households', 'household_members', 'accounts', 'account_opening_snapshots', 'categories', 'transactions', 'audit_events', 'idempotency_keys', 'recurrence_rules', 'recurrence_occurrences', 'food_budgets', 'food_budget_alerts', 'food_budget_sources')
         AND tableowner = 'app_migrator'`,
    );
    expect(owners.rows).toHaveLength(13);
  });

  it('limits idempotency records to their actor and prevents record mutation', async () => {
    const householdId = randomUUID();
    const actorId = randomUUID();
    const idempotencyKey = randomUUID();
    await client.query('INSERT INTO households (id, name) VALUES ($1, $2)', [
      householdId,
      'Idempotency RLS household',
    ]);
    await client.query(
      "INSERT INTO household_members (household_id, user_id, role) VALUES ($1, $2, 'member')",
      [householdId, actorId],
    );

    await expect(
      asUser(actorId, () =>
        runtimeClient.query(
          `INSERT INTO idempotency_keys
            (household_id, actor_id, operation, key, payload_hash, response_status, response_body)
           VALUES ($1, $2, 'create_transaction', $3, $4, 201, '{}'::jsonb)`,
          [householdId, actorId, idempotencyKey, 'a'.repeat(64)],
        ),
      ),
    ).resolves.toMatchObject({ rowCount: 1 });

    await expect(
      asUser(randomUUID(), () =>
        runtimeClient.query('SELECT id FROM idempotency_keys WHERE key = $1', [
          idempotencyKey,
        ]),
      ),
    ).resolves.toMatchObject({ rowCount: 0 });

    await expect(
      asUser(actorId, () =>
        runtimeClient.query('UPDATE idempotency_keys SET response_status = 200 WHERE key = $1', [
          idempotencyKey,
        ]),
      ),
    ).rejects.toMatchObject({ code: '42501' });
  });
});
