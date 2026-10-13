import { randomUUID } from 'node:crypto';

import { Client } from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { runMigrations } from '../src/migrate.js';

const databaseUrl = process.env['DATABASE_URL'];

if (databaseUrl === undefined) {
  throw new Error('DATABASE_URL is required for installment integration tests');
}

const databaseName = `installment_test_${randomUUID().replaceAll('-', '')}`;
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
  await adminClient.query(`DROP DATABASE IF EXISTS ${quoteIdentifier(databaseName)} WITH (FORCE)`);
  await adminClient.end();
});

describe('installment persistence', () => {
  it('isolates plans and installment links by household and keeps plan numbering unique', async () => {
    const firstHouseholdId = randomUUID();
    const secondHouseholdId = randomUUID();
    const firstMemberId = randomUUID();
    const secondMemberId = randomUUID();
    await client.query(
      'INSERT INTO households (id, name) VALUES ($1, $2), ($3, $4)',
      [firstHouseholdId, 'Sample installment household one', secondHouseholdId, 'Sample installment household two'],
    );
    await client.query(
      `INSERT INTO household_members (household_id, user_id, role)
       VALUES ($1, $2, 'member'), ($3, $4, 'member')`,
      [firstHouseholdId, firstMemberId, secondHouseholdId, secondMemberId],
    );

    const firstPlan = await client.query<{ readonly id: string }>(
      `INSERT INTO installment_plans
        (household_id, description, total_amount_cents, installment_count, purchase_date, first_due_date, responsible_party)
       VALUES ($1, 'Sample appliance purchase', 100, 3, DATE '2026-01-10', DATE '2026-01-31', 'shared')
       RETURNING id`,
      [firstHouseholdId],
    );
    const planId = firstPlan.rows[0]!.id;
    const transaction = await client.query<{ readonly id: string }>(
      `INSERT INTO transactions
        (household_id, type, description, amount_cents, accounting_period, due_date, status, responsible_party)
       VALUES ($1, 'expense', 'Sample installment 1 of 3', 33, DATE '2026-01-01', DATE '2026-01-31', 'pending', 'shared')
       RETURNING id`,
      [firstHouseholdId],
    );
    await client.query(
      `INSERT INTO installment_occurrences (household_id, plan_id, installment_number, transaction_id)
       VALUES ($1, $2, 1, $3)`,
      [firstHouseholdId, planId, transaction.rows[0]!.id],
    );

    const visiblePlans = await asUser(firstMemberId, () => runtimeClient.query<{ readonly id: string }>(
      'SELECT id FROM installment_plans ORDER BY id',
    ));
    expect(visiblePlans.rows.map(({ id }) => id)).toEqual([planId]);
    const visibleInstallments = await asUser(firstMemberId, () => runtimeClient.query<{ readonly installment_number: number }>(
      'SELECT installment_number FROM installment_occurrences ORDER BY installment_number',
    ));
    expect(visibleInstallments.rows).toEqual([{ installment_number: 1 }]);

    const foreignPlan = await client.query<{ readonly id: string }>(
      `INSERT INTO installment_plans
        (household_id, description, total_amount_cents, installment_count, purchase_date, first_due_date, responsible_party)
       VALUES ($1, 'Private sample purchase', 200, 2, DATE '2026-01-20', DATE '2026-02-01', 'shared')
       RETURNING id`,
      [secondHouseholdId],
    );
    const foreignTransaction = await client.query<{ readonly id: string }>(
      `INSERT INTO transactions
        (household_id, type, description, amount_cents, accounting_period, due_date, status, responsible_party)
       VALUES ($1, 'expense', 'Private sample installment', 100, DATE '2026-02-01', DATE '2026-02-01', 'pending', 'shared')
       RETURNING id`,
      [secondHouseholdId],
    );
    await client.query(
      `INSERT INTO installment_occurrences (household_id, plan_id, installment_number, transaction_id)
       VALUES ($1, $2, 1, $3)`,
      [secondHouseholdId, foreignPlan.rows[0]!.id, foreignTransaction.rows[0]!.id],
    );

    const hiddenPlans = await asUser(firstMemberId, () => runtimeClient.query<{ readonly id: string }>(
      'SELECT id FROM installment_plans ORDER BY id',
    ));
    expect(hiddenPlans.rows.map(({ id }) => id)).toEqual([planId]);
    const hiddenInstallments = await asUser(firstMemberId, () => runtimeClient.query<{ readonly installment_number: number }>(
      'SELECT installment_number FROM installment_occurrences ORDER BY installment_number',
    ));
    expect(hiddenInstallments.rows).toEqual([{ installment_number: 1 }]);

    await expect(client.query(
      `INSERT INTO installment_occurrences (household_id, plan_id, installment_number, transaction_id)
       VALUES ($1, $2, 1, $3)`,
      [firstHouseholdId, planId, randomUUID()],
    )).rejects.toMatchObject({ code: '23505' });
    await expect(client.query(
      `INSERT INTO installment_occurrences (household_id, plan_id, installment_number, transaction_id)
       VALUES ($1, $2, 2, $3)`,
      [firstHouseholdId, planId, foreignTransaction.rows[0]!.id],
    )).rejects.toMatchObject({ code: '23503' });

    const history = await client.query<{ readonly entity_type: string }>(
      `SELECT entity_type FROM audit_events WHERE entity_id IN ($1, $2) ORDER BY entity_type`,
      [planId, (await client.query<{ readonly id: string }>(
        'SELECT id FROM installment_occurrences WHERE household_id = $1 AND plan_id = $2',
        [firstHouseholdId, planId],
      )).rows[0]!.id],
    );
    expect(history.rows.map(({ entity_type }) => entity_type)).toEqual(['installment_occurrences', 'installment_plans']);
  });
});
