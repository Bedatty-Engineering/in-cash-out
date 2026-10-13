import { randomUUID } from 'node:crypto';

import { Client } from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { runMigrations } from '../src/migrate.js';

const databaseUrl = process.env['DATABASE_URL'];

if (databaseUrl === undefined) {
  throw new Error('DATABASE_URL is required for Food budget integration tests');
}

const databaseName = `food_budget_test_${randomUUID().replaceAll('-', '')}`;
const testDatabaseUrl = new URL(databaseUrl);
testDatabaseUrl.pathname = `/${databaseName}`;
const adminClient = new Client({ connectionString: databaseUrl });
const client = new Client({ connectionString: testDatabaseUrl.toString() });
const runtimeDatabaseUrl = new URL(testDatabaseUrl);
runtimeDatabaseUrl.username = 'app_runtime';
runtimeDatabaseUrl.password = 'local-only-app-password';
const runtimeClient = new Client({ connectionString: runtimeDatabaseUrl.toString() });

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

async function createHousehold(name: string): Promise<string> {
  const result = await client.query<{ readonly id: string }>(
    'INSERT INTO households (name) VALUES ($1) RETURNING id',
    [name],
  );
  return result.rows[0]!.id;
}

async function createFoodCategory(householdId: string): Promise<string> {
  const result = await client.query<{ readonly id: string }>(
    `INSERT INTO categories (household_id, name, type)
     VALUES ($1, 'Food', 'expense') RETURNING id`,
    [householdId],
  );
  return result.rows[0]!.id;
}

async function createBudget(householdId: string, limitCents: number): Promise<void> {
  await client.query(
    `INSERT INTO food_budgets (household_id, competence, limit_cents)
     VALUES ($1, DATE '2026-09-01', $2)`,
    [householdId, limitCents],
  );
}

async function createFoodExpense(
  householdId: string,
  categoryId: string,
  description: string,
  amountCents: number,
  status: 'planned' | 'pending' | 'paid' | 'cancelled',
): Promise<string> {
  const account = await client.query<{ readonly id: string }>(
    "INSERT INTO accounts (household_id, name, type, balance_class) VALUES ($1, 'Food expense account', 'checking', 'asset') RETURNING id",
    [householdId],
  );
  await client.query(
    "INSERT INTO account_opening_snapshots (household_id, account_id, balance_cents, as_of_date, actor_user_id) VALUES ($1, $2, 0, DATE '2026-08-31', $3)",
    [householdId, account.rows[0]!.id, randomUUID()],
  );
  const result = await client.query<{ readonly id: string }>(
    `INSERT INTO transactions
      (household_id, type, description, amount_cents, accounting_period, due_date,
       status, settled_at, responsible_party, category_id, account_id)
     VALUES ($1, 'expense', $2, $3, DATE '2026-09-01', DATE '2026-09-15', $4,
       CASE WHEN $4 = 'paid' THEN TIMESTAMPTZ '2026-09-15T12:00:00Z' ELSE NULL END,
       'shared', $5, $6)
     RETURNING id`,
    [householdId, description, amountCents, status, categoryId, account.rows[0]!.id],
  );
  return result.rows[0]!.id;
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

describe('Food budget persistence', () => {
  it('creates one in-app alert per reached threshold and retains it after recalculation', async () => {
    const householdId = await createHousehold('Food budget household');
    const categoryId = await createFoodCategory(householdId);
    await createBudget(householdId, 10_000);
    const paidTransactionId = await createFoodExpense(
      householdId,
      categoryId,
      'Sample paid food expense',
      8_000,
      'paid',
    );

    await expect(
      client.query<{ readonly threshold_percent: number }>(
        'SELECT threshold_percent FROM food_budget_alerts WHERE household_id = $1 ORDER BY threshold_percent',
        [householdId],
      ),
    ).resolves.toMatchObject({ rows: [{ threshold_percent: 80 }] });

    await createFoodExpense(
      householdId,
      categoryId,
      'Sample additional paid food expense',
      4_000,
      'paid',
    );
    await client.query('UPDATE transactions SET amount_cents = 100 WHERE id = $1', [
      paidTransactionId,
    ]);

    const alerts = await client.query<{
      readonly threshold_percent: number;
      readonly consumed_cents: string;
    }>(
      `SELECT threshold_percent, consumed_cents::text AS consumed_cents
       FROM food_budget_alerts WHERE household_id = $1 ORDER BY threshold_percent`,
      [householdId],
    );
    expect(alerts.rows).toEqual([
      { threshold_percent: 80, consumed_cents: '8000' },
      { threshold_percent: 100, consumed_cents: '12000' },
    ]);

    const foodAlertAudits = await client.query<{ readonly count: string }>(
      `SELECT count(*)::text AS count FROM audit_events
       WHERE household_id = $1 AND entity_type = 'food_budget_alerts'`,
      [householdId],
    );
    expect(foodAlertAudits.rows[0]?.count).toBe('2');

    await expect(
      client.query(
        `INSERT INTO food_budgets (household_id, competence, limit_cents)
         VALUES ($1, DATE '2026-09-01', 20000)`,
        [householdId],
      ),
    ).rejects.toMatchObject({ code: '23505' });
  });

  it('isolates budget configuration and alerts by household', async () => {
    const firstHousehold = await createHousehold('First Food household');
    const secondHousehold = await createHousehold('Second Food household');
    const firstUser = randomUUID();
    const secondUser = randomUUID();
    await client.query(
      `INSERT INTO household_members (household_id, user_id, role)
       VALUES ($1, $2, 'member'), ($3, $4, 'administrator')`,
      [firstHousehold, firstUser, secondHousehold, secondUser],
    );
    await createBudget(firstHousehold, 10_000);
    await createBudget(secondHousehold, 20_000);
    const categoryId = await createFoodCategory(firstHousehold);
    await createFoodExpense(firstHousehold, categoryId, 'Household alert', 8_000, 'paid');

    const visibleBudgets = await asUser(firstUser, () =>
      runtimeClient.query<{ readonly household_id: string }>(
        'SELECT household_id FROM food_budgets',
      ),
    );
    expect(visibleBudgets.rows.map((row) => row.household_id)).toEqual([
      firstHousehold,
    ]);

    const visibleAlerts = await asUser(firstUser, () =>
      runtimeClient.query<{ readonly household_id: string }>(
        'SELECT household_id FROM food_budget_alerts',
      ),
    );
    expect(visibleAlerts.rows.map((row) => row.household_id)).toEqual([
      firstHousehold,
    ]);

    await expect(
      asUser(firstUser, () =>
        runtimeClient.query(
          `INSERT INTO food_budgets (household_id, competence, limit_cents)
           VALUES ($1, DATE '2026-10-01', 15000)`,
          [secondHousehold],
        ),
      ),
    ).rejects.toMatchObject({ code: '42501' });

    await expect(
      asUser(firstUser, () =>
        runtimeClient.query(
          `INSERT INTO food_budget_alerts
            (household_id, competence, threshold_percent, limit_cents, consumed_cents)
           VALUES ($1, DATE '2026-10-01', 80, 10000, 8000)`,
          [firstHousehold],
        ),
      ),
    ).rejects.toMatchObject({ code: '42501' });
  });
});
