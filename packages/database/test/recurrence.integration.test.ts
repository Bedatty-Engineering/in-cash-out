import { randomUUID } from 'node:crypto';

import { Client } from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { runMigrations } from '../src/migrate.js';

const databaseUrl = process.env['DATABASE_URL'];

if (databaseUrl === undefined) {
  throw new Error('DATABASE_URL is required for recurrence integration tests');
}

const databaseName = `recurrence_test_${randomUUID().replaceAll('-', '')}`;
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

async function createRule(householdId: string, description: string): Promise<string> {
  const result = await client.query<{ readonly id: string }>(
    `INSERT INTO recurrence_rules
      (household_id, description, transaction_type, amount_cents, responsible_party,
       interval_unit, interval_count, start_date)
     VALUES ($1, $2, 'expense', 1000, 'shared', 'month', 1, DATE '2026-01-31')
     RETURNING id`,
    [householdId, description],
  );
  return result.rows[0]!.id;
}

async function createTransaction(householdId: string, description: string): Promise<string> {
  const result = await client.query<{ readonly id: string }>(
    `INSERT INTO transactions
      (household_id, type, description, amount_cents, accounting_period, due_date, status, responsible_party)
     VALUES ($1, 'expense', $2, 1000, DATE '2026-01-01', DATE '2026-01-31', 'pending', 'shared')
     RETURNING id`,
    [householdId, description],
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

describe('recurrence persistence', () => {
  it('stores rules and occurrence links with an idempotent rule-date key', async () => {
    const householdId = await createHousehold('Recurrence schema household');
    const ruleId = await createRule(householdId, 'Sample monthly expense');
    const firstTransactionId = await createTransaction(householdId, 'Generated occurrence one');
    const secondTransactionId = await createTransaction(householdId, 'Generated occurrence duplicate');

    await expect(
      client.query(
        `INSERT INTO recurrence_occurrences
          (household_id, rule_id, occurrence_date, transaction_id)
         VALUES ($1, $2, DATE '2026-01-31', $3)`,
        [householdId, ruleId, firstTransactionId],
      ),
    ).resolves.toMatchObject({ rowCount: 1 });

    await expect(
      client.query(
        `INSERT INTO recurrence_occurrences
          (household_id, rule_id, occurrence_date, transaction_id)
         VALUES ($1, $2, DATE '2026-01-31', $3)`,
        [householdId, ruleId, secondTransactionId],
      ),
    ).rejects.toMatchObject({ code: '23505' });

    const audit = await client.query<{
      readonly action: string;
      readonly entity_type: string;
    }>(
      `SELECT action, entity_type FROM audit_events
       WHERE entity_id IN ($1, $2) ORDER BY entity_type`,
      [ruleId, (await client.query<{ readonly id: string }>(
        'SELECT id FROM recurrence_occurrences WHERE household_id = $1 AND rule_id = $2',
        [householdId, ruleId],
      )).rows[0]!.id],
    );
    expect(audit.rows).toEqual([
      { action: 'INSERT', entity_type: 'recurrence_occurrences' },
      { action: 'INSERT', entity_type: 'recurrence_rules' },
    ]);
  });

  it('rejects non-positive intervals and isolates recurrence rules by household', async () => {
    const firstHousehold = await createHousehold('First recurrence household');
    const secondHousehold = await createHousehold('Second recurrence household');
    const firstUser = randomUUID();
    const secondUser = randomUUID();
    await client.query(
      `INSERT INTO household_members (household_id, user_id, role)
       VALUES ($1, $2, 'member'), ($3, $4, 'administrator')`,
      [firstHousehold, firstUser, secondHousehold, secondUser],
    );
    const firstRuleId = await createRule(firstHousehold, 'Visible recurring expense');
    const secondRuleId = await createRule(secondHousehold, 'Private recurring expense');
    const firstTransactionId = await createTransaction(firstHousehold, 'First household occurrence');
    const secondTransactionId = await createTransaction(secondHousehold, 'Second household occurrence');
    await client.query(
      `INSERT INTO recurrence_occurrences
        (household_id, rule_id, occurrence_date, transaction_id)
       VALUES ($1, $2, DATE '2026-01-31', $3), ($4, $5, DATE '2026-01-31', $6)`,
      [firstHousehold, firstRuleId, firstTransactionId, secondHousehold, secondRuleId, secondTransactionId],
    );

    await expect(
      client.query(
        `INSERT INTO recurrence_rules
          (household_id, description, transaction_type, amount_cents, responsible_party,
           interval_unit, interval_count, start_date)
         VALUES ($1, 'Invalid interval', 'expense', 1000, 'shared', 'week', 0, DATE '2026-01-01')`,
        [firstHousehold],
      ),
    ).rejects.toMatchObject({ code: '23514' });

    const visible = await asUser(firstUser, () =>
      runtimeClient.query<{ readonly description: string }>(
        'SELECT description FROM recurrence_rules ORDER BY description',
      ),
    );
    expect(visible.rows.map((row) => row.description)).toEqual([
      'Visible recurring expense',
    ]);

    const visibleOccurrences = await asUser(firstUser, () =>
      runtimeClient.query<{ readonly rule_id: string }>(
        'SELECT rule_id FROM recurrence_occurrences',
      ),
    );
    expect(visibleOccurrences.rows.map((row) => row.rule_id)).toEqual([firstRuleId]);

    await expect(
      asUser(firstUser, () =>
        runtimeClient.query(
          `INSERT INTO recurrence_rules
            (household_id, description, transaction_type, amount_cents, responsible_party,
             interval_unit, interval_count, start_date)
           VALUES ($1, 'Forbidden recurring expense', 'expense', 1000, 'shared', 'week', 1, DATE '2026-01-01')`,
          [secondHousehold],
        ),
      ),
    ).rejects.toMatchObject({ code: '42501' });
  });
});
