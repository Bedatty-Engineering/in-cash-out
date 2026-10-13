import { randomUUID } from 'node:crypto';

import { Client } from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { runMigrations } from '../src/migrate.js';

const databaseUrl = process.env['DATABASE_URL'];
if (databaseUrl === undefined) throw new Error('DATABASE_URL is required for Fund/Pix integration tests');
const databaseName = `fund_pix_test_${randomUUID().replaceAll('-', '')}`;
const testDatabaseUrl = new URL(databaseUrl);
testDatabaseUrl.pathname = `/${databaseName}`;
const adminClient = new Client({ connectionString: databaseUrl });
const client = new Client({ connectionString: testDatabaseUrl.toString() });
const runtimeDatabaseUrl = new URL(testDatabaseUrl);
runtimeDatabaseUrl.username = 'app_runtime';
runtimeDatabaseUrl.password = 'local-only-app-password';
const runtimeClient = new Client({ connectionString: runtimeDatabaseUrl.toString() });
const concurrentRuntimeClient = new Client({ connectionString: runtimeDatabaseUrl.toString() });

function quoteIdentifier(identifier: string): string {
  return `"${identifier.replaceAll('"', '""')}"`;
}

async function asUserWith<T>(databaseClient: Client, userId: string, operation: () => Promise<T>): Promise<T> {
  await databaseClient.query('BEGIN');
  try {
    await databaseClient.query('SET LOCAL ROLE app_authenticated');
    await databaseClient.query("SELECT set_config('request.jwt.claim.sub', $1, true)", [userId]);
    const result = await operation();
    await databaseClient.query('COMMIT');
    return result;
  } catch (error: unknown) {
    await databaseClient.query('ROLLBACK');
    throw error;
  }
}

async function asUser<T>(userId: string, operation: () => Promise<T>): Promise<T> {
  return asUserWith(runtimeClient, userId, operation);
}

beforeAll(async () => {
  await adminClient.connect();
  await adminClient.query(`CREATE DATABASE ${quoteIdentifier(databaseName)}`);
  await runMigrations({ databaseUrl: testDatabaseUrl.toString(), migrationsDirectory: new URL('../migrations/', import.meta.url).pathname });
  await client.connect();
  await runtimeClient.connect();
  await concurrentRuntimeClient.connect();
});

afterAll(async () => {
  await client.end();
  await runtimeClient.end();
  await concurrentRuntimeClient.end();
  await adminClient.query(`DROP DATABASE IF EXISTS ${quoteIdentifier(databaseName)} WITH (FORCE)`);
  await adminClient.end();
});

describe('Fund/Pix receivable persistence', () => {
  it('persists a receivable without a due date as open and keeps its account effect', async () => {
    const householdId = randomUUID();
    const userId = randomUUID();
    const accountId = randomUUID();
    const advanceId = randomUUID();
    await client.query('INSERT INTO households (id, name) VALUES ($1, $2)', [householdId, 'No due date household']);
    await client.query("INSERT INTO household_members (household_id, user_id, role) VALUES ($1, $2, 'member')", [householdId, userId]);
    await client.query("INSERT INTO accounts (id, household_id, name, type, balance_class) VALUES ($1, $2, 'Checking', 'checking', 'asset')", [accountId, householdId]);
    await client.query('INSERT INTO account_opening_snapshots (household_id, account_id, balance_cents, as_of_date, actor_user_id) VALUES ($1, $2, 50000, DATE \'2026-08-31\', $3)', [householdId, accountId, userId]);

    const created = await client.query<{ readonly due_date: Date | null; readonly status: string; readonly account_effect_cents: string }>(
      `INSERT INTO fund_pix_advances (id, household_id, description, counterparty_name, principal_cents, advance_date, due_date, source_account_id)
       VALUES ($1, $2, 'Flexible repayment', 'Alex', 12000, DATE '2026-09-01', NULL, $3)
       RETURNING due_date, status, account_effect_cents::text`, [advanceId, householdId, accountId],
    );
    expect(created.rows[0]).toEqual({ due_date: null, status: 'open', account_effect_cents: '-12000' });
  });

  it('requires same-household accounts and derives outstanding principal through audited repayments and reversals', async () => {
    const householdId = randomUUID();
    const otherHouseholdId = randomUUID();
    const userId = randomUUID();
    const accountId = randomUUID();
    const otherAccountId = randomUUID();
    const advanceId = randomUUID();
    const otherAdvanceId = randomUUID();
    const repaymentId = randomUUID();
    await client.query(`INSERT INTO households (id, name) VALUES ($1, 'Fund/Pix household'), ($2, 'Other household')`, [householdId, otherHouseholdId]);
    await client.query(`INSERT INTO household_members (household_id, user_id, role) VALUES ($1, $2, 'member')`, [householdId, userId]);
    await client.query(`INSERT INTO accounts (id, household_id, name, type, balance_class) VALUES ($1, $2, 'Source account', 'checking', 'asset'), ($3, $4, 'Other account', 'checking', 'asset')`, [accountId, householdId, otherAccountId, otherHouseholdId]);
    await client.query(`INSERT INTO account_opening_snapshots (household_id, account_id, balance_cents, as_of_date, actor_user_id) VALUES ($1, $2, 0, DATE '2026-08-31', $3), ($4, $5, 0, DATE '2026-08-31', $6)`, [householdId, accountId, userId, otherHouseholdId, otherAccountId, randomUUID()]);

    await expect(client.query(
      `INSERT INTO fund_pix_advances (household_id, description, counterparty_name, principal_cents, advance_date, due_date, source_account_id)
       VALUES ($1, 'Short-term advance', 'Alex', 50000, DATE '2026-09-01', DATE '2026-10-01', NULL)`,
      [householdId],
    )).rejects.toMatchObject({ code: '23502' });
    await expect(client.query(
      `INSERT INTO fund_pix_advances (household_id, description, counterparty_name, principal_cents, advance_date, due_date, source_account_id)
       VALUES ($1, 'Short-term advance', 'Alex', 50000, DATE '2026-09-01', DATE '2026-10-01', $2)`,
      [householdId, otherAccountId],
    )).rejects.toMatchObject({ code: '23503' });

    await client.query(
      `INSERT INTO fund_pix_advances (id, household_id, description, counterparty_name, principal_cents, advance_date, due_date, source_account_id)
       VALUES ($1, $2, 'Short-term advance', 'Alex', 50000, DATE '2026-09-01', DATE '2026-10-01', $3)`,
      [advanceId, householdId, accountId],
    );
    await client.query(
      `INSERT INTO fund_pix_advances (id, household_id, description, counterparty_name, principal_cents, advance_date, due_date, source_account_id)
       VALUES ($1, $2, 'Other household advance', 'Jamie', 8000, DATE '2026-09-01', DATE '2026-10-01', $3)`,
      [otherAdvanceId, otherHouseholdId, otherAccountId],
    );
    await expect(client.query(
      `INSERT INTO fund_pix_repayments (household_id, advance_id, amount_cents, destination_account_id, paid_at)
       VALUES ($1, $2, 10000, $3, clock_timestamp())`,
      [householdId, advanceId, otherAccountId],
    )).rejects.toMatchObject({ code: '23503' });

    await asUser(userId, async () => {
      const visibleAdvances = await runtimeClient.query<{ readonly id: string }>('SELECT id FROM fund_pix_advances');
      expect(visibleAdvances.rows.map((row) => row.id)).toEqual([advanceId]);
      await runtimeClient.query(
        `INSERT INTO fund_pix_repayments (id, household_id, advance_id, amount_cents, destination_account_id, paid_at)
         VALUES ($1, $2, $3, 20000, $4, clock_timestamp())`,
        [repaymentId, householdId, advanceId, accountId],
      );
      const partial = await runtimeClient.query<{ readonly status: string; readonly outstanding_cents: string }>(
        `SELECT advance.status, (advance.principal_cents - COALESCE(SUM(repayment.amount_cents) FILTER (WHERE repayment.status = 'paid'), 0))::text AS outstanding_cents
         FROM fund_pix_advances AS advance LEFT JOIN fund_pix_repayments AS repayment
           ON repayment.household_id = advance.household_id AND repayment.advance_id = advance.id
         WHERE advance.id = $1 GROUP BY advance.id`, [advanceId],
      );
      expect(partial.rows[0]).toEqual({ status: 'partially_repaid', outstanding_cents: '30000' });
      const currentEffects = await runtimeClient.query<{ readonly advance_effect: string; readonly repayment_effect: string }>(
        `SELECT advance.account_effect_cents::text AS advance_effect, repayment.account_effect_cents::text AS repayment_effect
         FROM fund_pix_advances AS advance JOIN fund_pix_repayments AS repayment
           ON repayment.household_id = advance.household_id AND repayment.advance_id = advance.id
         WHERE advance.id = $1 AND repayment.id = $2`, [advanceId, repaymentId],
      );
      expect(currentEffects.rows[0]).toEqual({ advance_effect: '-50000', repayment_effect: '20000' });
      await runtimeClient.query(
        `UPDATE fund_pix_repayments SET status = 'reversed', reversed_at = clock_timestamp(), reversal_reason = 'Duplicate receipt'
         WHERE id = $1 AND household_id = $2`, [repaymentId, householdId],
      );
      const restored = await runtimeClient.query<{ readonly status: string; readonly outstanding_cents: string }>(
        `SELECT advance.status, (advance.principal_cents - COALESCE(SUM(repayment.amount_cents) FILTER (WHERE repayment.status = 'paid'), 0))::text AS outstanding_cents
         FROM fund_pix_advances AS advance LEFT JOIN fund_pix_repayments AS repayment
           ON repayment.household_id = advance.household_id AND repayment.advance_id = advance.id
         WHERE advance.id = $1 GROUP BY advance.id`, [advanceId],
      );
      expect(restored.rows[0]).toEqual({ status: 'open', outstanding_cents: '50000' });
      const reversedEffect = await runtimeClient.query<{ readonly account_effect_cents: string }>(
        'SELECT account_effect_cents::text FROM fund_pix_repayments WHERE id = $1', [repaymentId],
      );
      expect(reversedEffect.rows[0]?.account_effect_cents).toBe('0');
      await runtimeClient.query(
        `INSERT INTO fund_pix_repayments (household_id, advance_id, amount_cents, destination_account_id, paid_at)
         VALUES ($1, $2, 50000, $3, clock_timestamp())`, [householdId, advanceId, accountId],
      );
      const repaid = await runtimeClient.query<{ readonly status: string }>('SELECT status FROM fund_pix_advances WHERE id = $1', [advanceId]);
      expect(repaid.rows[0]?.status).toBe('repaid');
      const accountBalance = await runtimeClient.query<{ readonly opening_balance_cents: string }>(
        'SELECT opening_balance_cents::text FROM accounts WHERE id = $1', [accountId],
      );
      expect(accountBalance.rows[0]?.opening_balance_cents).toBe('0');
    });

    await expect(asUser(userId, () => runtimeClient.query(
      `INSERT INTO fund_pix_repayments (household_id, advance_id, amount_cents, destination_account_id, paid_at)
       VALUES ($1, $2, 1, $3, clock_timestamp())`, [householdId, advanceId, accountId],
    ))).rejects.toMatchObject({ code: '23514' });
    await expect(asUser(userId, () => runtimeClient.query(
      `UPDATE fund_pix_advances SET status = 'cancelled', cancelled_at = clock_timestamp(), cancellation_reason = 'Invalid'
       WHERE id = $1`, [advanceId],
    ))).rejects.toMatchObject({ code: '23514' });

    await expect(asUser(userId, async () => runtimeClient.query('DELETE FROM fund_pix_advances WHERE id = $1', [advanceId])))
      .rejects.toMatchObject({ code: '42501' });
    const auditRows = await client.query<{ readonly entity_type: string; readonly action: string }>(
      `SELECT entity_type, action FROM audit_events WHERE household_id = $1 AND entity_id IN ($2, $3) ORDER BY created_at`,
      [householdId, advanceId, repaymentId],
    );
    expect(auditRows.rows).toEqual([
      { entity_type: 'fund_pix_advances', action: 'INSERT' },
      { entity_type: 'fund_pix_repayments', action: 'INSERT' },
      { entity_type: 'fund_pix_advances', action: 'UPDATE' },
      { entity_type: 'fund_pix_repayments', action: 'UPDATE' },
      { entity_type: 'fund_pix_advances', action: 'UPDATE' },
      { entity_type: 'fund_pix_advances', action: 'UPDATE' },
    ]);
  });

  it('allows cancellation only with no effective repayment and audits the cancellation', async () => {
    const householdId = randomUUID();
    const userId = randomUUID();
    const accountId = randomUUID();
    const advanceId = randomUUID();
    await client.query(`INSERT INTO households (id, name) VALUES ($1, 'Cancellation household')`, [householdId]);
    await client.query(`INSERT INTO household_members (household_id, user_id, role) VALUES ($1, $2, 'member')`, [householdId, userId]);
    await client.query(`INSERT INTO accounts (id, household_id, name, type, balance_class) VALUES ($1, $2, 'Checking', 'checking', 'asset')`, [accountId, householdId]);
    await client.query(`INSERT INTO account_opening_snapshots (household_id, account_id, balance_cents, as_of_date, actor_user_id) VALUES ($1, $2, 0, DATE '2026-08-31', $3)`, [householdId, accountId, userId]);
    await client.query(
      `INSERT INTO fund_pix_advances (id, household_id, description, counterparty_name, principal_cents, advance_date, due_date, source_account_id)
       VALUES ($1, $2, 'Advance', 'Morgan', 10000, DATE '2026-09-01', DATE '2026-10-01', $3)`,
      [advanceId, householdId, accountId],
    );
    await asUser(userId, async () => {
      await runtimeClient.query("SELECT set_config('app.fund_pix_repayment_sync', 'on', true)");
      await expect(runtimeClient.query(
        "UPDATE fund_pix_advances SET status = 'repaid' WHERE id = $1", [advanceId],
      )).rejects.toMatchObject({ code: '23514' });
    });
    await expect(asUser(userId, () => runtimeClient.query(
      'UPDATE fund_pix_advances SET principal_cents = 9000 WHERE id = $1', [advanceId],
    ))).rejects.toMatchObject({ code: '23514' });
    await expect(asUser(userId, () => runtimeClient.query(
      "UPDATE fund_pix_advances SET due_date = DATE '2026-11-01' WHERE id = $1", [advanceId],
    ))).rejects.toMatchObject({ code: '23514' });
    await asUser(userId, async () => {
      const cancelled = await runtimeClient.query<{ readonly status: string }>(
        `UPDATE fund_pix_advances SET status = 'cancelled', cancelled_at = clock_timestamp(), cancellation_reason = 'Entered in error', updated_at = clock_timestamp()
         WHERE id = $1 RETURNING status`, [advanceId],
      );
      expect(cancelled.rows[0]?.status).toBe('cancelled');
      const cancelledEffect = await runtimeClient.query<{ readonly account_effect_cents: string }>(
        'SELECT account_effect_cents::text FROM fund_pix_advances WHERE id = $1', [advanceId],
      );
      expect(cancelledEffect.rows[0]?.account_effect_cents).toBe('0');
    });
    const auditRows = await client.query<{ readonly action: string; readonly previous_state: { status: string }; readonly subsequent_state: { status: string } }>(
      `SELECT action, previous_state, subsequent_state FROM audit_events WHERE household_id = $1 AND entity_type = 'fund_pix_advances' AND entity_id = $2 ORDER BY created_at`,
      [householdId, advanceId],
    );
    expect(auditRows.rows).toHaveLength(2);
    expect(auditRows.rows[1]).toMatchObject({ action: 'UPDATE', previous_state: { status: 'open' }, subsequent_state: { status: 'cancelled' } });
  });

  it('serializes concurrent repayments to prevent overpayment', async () => {
    const householdId = randomUUID();
    const userId = randomUUID();
    const accountId = randomUUID();
    const advanceId = randomUUID();
    await client.query(`INSERT INTO households (id, name) VALUES ($1, 'Concurrent repayment household')`, [householdId]);
    await client.query(`INSERT INTO household_members (household_id, user_id, role) VALUES ($1, $2, 'member')`, [householdId, userId]);
    await client.query(`INSERT INTO accounts (id, household_id, name, type, balance_class) VALUES ($1, $2, 'Checking', 'checking', 'asset')`, [accountId, householdId]);
    await client.query(`INSERT INTO account_opening_snapshots (household_id, account_id, balance_cents, as_of_date, actor_user_id) VALUES ($1, $2, 0, DATE '2026-08-31', $3)`, [householdId, accountId, userId]);
    await client.query(
      `INSERT INTO fund_pix_advances (id, household_id, description, counterparty_name, principal_cents, advance_date, due_date, source_account_id)
       VALUES ($1, $2, 'Shared receivable', 'Taylor', 50000, DATE '2026-09-01', DATE '2026-10-01', $3)`,
      [advanceId, householdId, accountId],
    );

    const attempts = await Promise.allSettled([
      asUserWith(runtimeClient, userId, () => runtimeClient.query(
        `INSERT INTO fund_pix_repayments (household_id, advance_id, amount_cents, destination_account_id, paid_at)
         VALUES ($1, $2, 30000, $3, clock_timestamp())`, [householdId, advanceId, accountId],
      )),
      asUserWith(concurrentRuntimeClient, userId, () => concurrentRuntimeClient.query(
        `INSERT INTO fund_pix_repayments (household_id, advance_id, amount_cents, destination_account_id, paid_at)
         VALUES ($1, $2, 30000, $3, clock_timestamp())`, [householdId, advanceId, accountId],
      )),
    ]);
    expect(attempts.filter((attempt) => attempt.status === 'fulfilled')).toHaveLength(1);
    expect(attempts.filter((attempt) => attempt.status === 'rejected')).toHaveLength(1);
    const result = await client.query<{ readonly status: string; readonly repayment_count: string }>(
      `SELECT advance.status, count(repayment.id)::text AS repayment_count
       FROM fund_pix_advances AS advance LEFT JOIN fund_pix_repayments AS repayment
         ON repayment.household_id = advance.household_id AND repayment.advance_id = advance.id
       WHERE advance.id = $1 GROUP BY advance.id`, [advanceId],
    );
    expect(result.rows[0]).toEqual({ status: 'partially_repaid', repayment_count: '1' });
  });
});
