import { randomUUID } from 'node:crypto';

import { Client } from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { runMigrations } from '../src/migrate.js';

const databaseUrl = process.env['DATABASE_URL'];
if (databaseUrl === undefined) throw new Error('DATABASE_URL is required for Investment integration tests');
const databaseName = `investment_test_${randomUUID().replaceAll('-', '')}`;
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

function brazilToday(): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo' }).format(new Date());
}

function nextDate(date: string): string {
  const next = new Date(`${date}T00:00:00.000Z`);
  next.setUTCDate(next.getUTCDate() + 1);
  return next.toISOString().slice(0, 10);
}

function previousDate(date: string): string {
  const previous = new Date(`${date}T00:00:00.000Z`);
  previous.setUTCDate(previous.getUTCDate() - 1);
  return previous.toISOString().slice(0, 10);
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

async function createHousehold() {
  const householdId = randomUUID();
  const userId = randomUUID();
  const accountId = randomUUID();
  await client.query('INSERT INTO households (id, name) VALUES ($1, $2)', [householdId, `Investment household ${householdId}`]);
  await client.query("INSERT INTO household_members (household_id, user_id, role) VALUES ($1, $2, 'member')", [householdId, userId]);
  await client.query("INSERT INTO accounts (id, household_id, name, type, balance_class) VALUES ($1, $2, 'Checking', 'checking', 'asset')", [accountId, householdId]);
  await client.query("INSERT INTO account_opening_snapshots (household_id, account_id, balance_cents, as_of_date, actor_user_id) VALUES ($1, $2, 0, DATE '2025-12-31', $3)", [householdId, accountId, userId]);
  return { householdId, userId, accountId };
}

beforeAll(async () => {
  await adminClient.connect();
  await adminClient.query(`CREATE DATABASE ${quoteIdentifier(databaseName)}`);
  await runMigrations({ databaseUrl: testDatabaseUrl.toString(), migrationsDirectory: new URL('../migrations/', import.meta.url).pathname });
  await client.connect();
  await runtimeClient.connect();
});

afterAll(async () => {
  await client.end();
  await runtimeClient.end();
  await adminClient.query(`DROP DATABASE IF EXISTS ${quoteIdentifier(databaseName)} WITH (FORCE)`);
  await adminClient.end();
});

describe('Investment persistence', () => {
  it('limits daily closing validation to the affected date and still rejects a later deficit', async () => {
    const { householdId, userId, accountId } = await createHousehold();
    await client.query("INSERT INTO investment_openings (household_id, as_of_date, balance_cents) VALUES ($1, DATE '2026-01-01', 0)", [householdId]);
    const earlier = await asUser(userId, () => runtimeClient.query<{ readonly id: string }>(
      `INSERT INTO investment_movements (household_id, kind, amount_cents, movement_date, reason, investment_name, source_account_id)
       SELECT $1, 'contribution', 1, DATE '2026-01-01' + day, 'Synthetic daily entry', 'Bond', $2
       FROM generate_series(1, 120) AS day RETURNING id`, [householdId, accountId],
    ));
    expect(earlier.rows).toHaveLength(120);
    await asUser(userId, () => runtimeClient.query(
      `INSERT INTO investment_movements (household_id, kind, amount_cents, movement_date, reason, destination_account_id)
       VALUES ($1, 'withdrawal', 120, DATE '2026-09-27', 'Synthetic withdrawal', $2)`, [householdId, accountId],
    ));
    await expect(asUser(userId, () => runtimeClient.query(
      `INSERT INTO investment_movements (household_id, kind, amount_cents, movement_date, reason, destination_account_id)
       VALUES ($1, 'withdrawal', 1, DATE '2026-09-26', 'Would make a later day negative', $2)`, [householdId, accountId],
    ))).rejects.toMatchObject({ code: '23514' });

    const work = await client.query<{ readonly baseline_days: string; readonly affected_days: string }>(
      `SELECT count(DISTINCT movement_date)::text AS baseline_days,
         count(DISTINCT movement_date) FILTER (WHERE movement_date >= DATE '2026-09-27')::text AS affected_days
       FROM investment_movements WHERE household_id = $1 AND status = 'completed'`, [householdId],
    );
    expect(work.rows[0]).toEqual({ baseline_days: '121', affected_days: '1' });

    const definition = await client.query<{ readonly body: string }>(
      "SELECT pg_get_functiondef('public.validate_investment_daily_balances()'::regprocedure) AS body",
    );
    expect(definition.rows[0]?.body).toMatch(/movement_date\s*<\s*NEW\.movement_date/i);
    expect(definition.rows[0]?.body).toMatch(/movement_date\s*>=\s*NEW\.movement_date/i);
  });

  it('allows Brazil-local today and rejects future openings and movements in PostgreSQL', async () => {
    const today = brazilToday();
    const tomorrow = nextDate(today);
    const openingHousehold = await createHousehold();
    await asUser(openingHousehold.userId, () => runtimeClient.query(
      'INSERT INTO investment_openings (household_id, as_of_date, balance_cents) VALUES ($1, $2::date, 0)',
      [openingHousehold.householdId, today],
    ));
    const futureOpeningHousehold = await createHousehold();
    await expect(asUser(futureOpeningHousehold.userId, () => runtimeClient.query(
      'INSERT INTO investment_openings (household_id, as_of_date, balance_cents) VALUES ($1, $2::date, 0)',
      [futureOpeningHousehold.householdId, tomorrow],
    ))).rejects.toMatchObject({ code: '23514' });

    const movementHousehold = await createHousehold();
    await client.query('INSERT INTO investment_openings (household_id, as_of_date, balance_cents) VALUES ($1, $2::date, 0)', [movementHousehold.householdId, previousDate(today)]);
    const insertMovement = (movementDate: string) => asUser(movementHousehold.userId, () => runtimeClient.query(
      `INSERT INTO investment_movements (household_id, kind, amount_cents, movement_date, reason, investment_name, source_account_id)
       VALUES ($1, 'contribution', 1, $2::date, 'Date boundary test', 'Bond', $3)`,
      [movementHousehold.householdId, movementDate, movementHousehold.accountId],
    ));
    await expect(insertMovement(tomorrow)).rejects.toMatchObject({ code: '23514' });
    await expect(insertMovement(today)).resolves.toMatchObject({ rowCount: 1 });
  });

  it('keeps one immutable opening per household with member isolation and actor audit', async () => {
    const first = await createHousehold();
    const second = await createHousehold();
    const opening = await asUser(first.userId, async () => runtimeClient.query<{ readonly id: string }>(
      "INSERT INTO investment_openings (household_id, as_of_date, balance_cents) VALUES ($1, DATE '2026-08-31', 100) RETURNING id",
      [first.householdId],
    ));
    await expect(asUser(first.userId, async () => runtimeClient.query(
      "INSERT INTO investment_openings (household_id, as_of_date, balance_cents) VALUES ($1, DATE '2026-09-01', 200)",
      [first.householdId],
    ))).rejects.toMatchObject({ code: '23505' });
    await expect(asUser(first.userId, async () => runtimeClient.query(
      'UPDATE investment_openings SET balance_cents = 200 WHERE id = $1', [opening.rows[0]!.id],
    ))).rejects.toMatchObject({ code: '42501' });
    await expect(client.query(
      'UPDATE investment_openings SET balance_cents = 200 WHERE id = $1', [opening.rows[0]!.id],
    )).rejects.toMatchObject({ code: '23514' });
    await expect(asUser(second.userId, async () => runtimeClient.query(
      "INSERT INTO investment_openings (household_id, as_of_date, balance_cents) VALUES ($1, DATE '2026-08-31', 0)",
      [first.householdId],
    ))).rejects.toMatchObject({ code: '42501' });
    const visible = await asUser(second.userId, async () => runtimeClient.query('SELECT id FROM investment_openings'));
    expect(visible.rows).toEqual([]);
    const audit = await client.query<{ readonly actor_user_id: string; readonly previous_state: null; readonly subsequent_state: { balance_cents: number } }>(
      "SELECT actor_user_id, previous_state, subsequent_state FROM audit_events WHERE entity_type = 'investment_openings' AND entity_id = $1",
      [opening.rows[0]!.id],
    );
    expect(audit.rows).toMatchObject([{ actor_user_id: first.userId, previous_state: null, subsequent_state: { balance_cents: 100 } }]);
  });

  it('records movements without an opening while validating account and movement shape', async () => {
    const first = await createHousehold();
    const second = await createHousehold();
    const insert = (kind: string, amount: number, date: string, source: string | null, destination: string | null, name: string | null, reason = 'Recorded investment') =>
      asUser(first.userId, async () => runtimeClient.query(
        `INSERT INTO investment_movements
          (household_id, kind, amount_cents, movement_date, reason, investment_name, source_account_id, destination_account_id)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
        [first.householdId, kind, amount, date, reason, name, source, destination],
      ));
    await expect(insert('contribution', 1, '2026-09-01', first.accountId, null, 'Bond')).resolves.toMatchObject({ rowCount: 1 });
    await expect(insert('contribution', 1, '2026-09-01', second.accountId, null, 'Bond')).rejects.toMatchObject({ code: '23503' });
    await expect(insert('contribution', 1, '2026-09-01', null, null, 'Bond')).rejects.toMatchObject({ code: '23514' });
    await expect(insert('contribution', 1, '2026-09-01', first.accountId, null, ' ')).rejects.toMatchObject({ code: '23514' });
    await expect(insert('withdrawal', 1, '2026-09-01', null, null, null)).rejects.toMatchObject({ code: '23514' });
    await expect(insert('valuation_adjustment', 0, '2026-09-01', null, null, null)).rejects.toMatchObject({ code: '23514' });
    await expect(insert('valuation_adjustment', -1, '2026-09-01', first.accountId, null, null)).rejects.toMatchObject({ code: '23514' });
    await expect(insert('valuation_adjustment', -1, '2026-09-01', null, null, null, ' ')).rejects.toMatchObject({ code: '23514' });
    await expect(insert('withdrawal', 1, '2026-09-01', null, first.accountId, null)).resolves.toMatchObject({ rowCount: 1 });
  });

  it('validates same-day net balances and rejects reversal that makes a later day negative', async () => {
    const { householdId, userId, accountId } = await createHousehold();
    await client.query("INSERT INTO investment_openings (household_id, as_of_date, balance_cents) VALUES ($1, DATE '2026-08-31', 0)", [householdId]);
    const contributionId = randomUUID();
    await asUser(userId, async () => {
      await runtimeClient.query(
        `INSERT INTO investment_movements (household_id, kind, amount_cents, movement_date, reason, destination_account_id)
         VALUES ($1, 'withdrawal', 200, DATE '2026-09-01', 'Same-day sale', $2)`, [householdId, accountId],
      );
      await runtimeClient.query(
        `INSERT INTO investment_movements (id, household_id, kind, amount_cents, movement_date, reason, investment_name, source_account_id)
         VALUES ($1, $2, 'contribution', 200, DATE '2026-09-01', 'Same-day purchase', 'Bond', $3)`, [contributionId, householdId, accountId],
      );
    });
    await expect(asUser(userId, async () => runtimeClient.query(
      `INSERT INTO investment_movements (household_id, kind, amount_cents, movement_date, reason, destination_account_id)
       VALUES ($1, 'withdrawal', 1, DATE '2026-09-02', 'Would exceed balance', $2)`, [householdId, accountId],
    ))).rejects.toMatchObject({ code: '23514' });
    await asUser(userId, async () => runtimeClient.query(
      `INSERT INTO investment_movements (household_id, kind, amount_cents, movement_date, reason, investment_name, source_account_id)
       VALUES ($1, 'contribution', 100, DATE '2026-09-02', 'New investment', 'Bond', $2)`, [householdId, accountId],
    ));
    await asUser(userId, async () => runtimeClient.query(
      `INSERT INTO investment_movements (household_id, kind, amount_cents, movement_date, reason, destination_account_id)
       VALUES ($1, 'withdrawal', 100, DATE '2026-09-03', 'Withdrawal', $2)`, [householdId, accountId],
    ));
    await expect(asUser(userId, async () => runtimeClient.query(
      `UPDATE investment_movements SET status = 'reversed', reversed_at = clock_timestamp(), reversal_reason = 'Duplicate booking'
       WHERE id = $1`, [contributionId],
    ))).rejects.toMatchObject({ code: '23514' });
    const original = await client.query<{ readonly status: string }>('SELECT status FROM investment_movements WHERE id = $1', [contributionId]);
    expect(original.rows).toEqual([{ status: 'completed' }]);
  });

  it('permits audited reversal while retaining identity and forbids mutation or deletion', async () => {
    const { householdId, userId, accountId } = await createHousehold();
    const movement = randomUUID();
    await asUser(userId, async () => runtimeClient.query(
      `INSERT INTO investment_movements (id, household_id, kind, amount_cents, movement_date, reason, investment_name, source_account_id)
       VALUES ($1, $2, 'contribution', 50, DATE '2026-09-01', 'Cash need', 'Fund', $3)`, [movement, householdId, accountId],
    ));
    await expect(asUser(userId, async () => runtimeClient.query(
      'UPDATE investment_movements SET amount_cents = 40 WHERE id = $1', [movement],
    ))).rejects.toMatchObject({ code: '23514' });
    await expect(asUser(userId, async () => runtimeClient.query(
      "UPDATE investment_movements SET status = 'reversed', reversed_at = clock_timestamp() WHERE id = $1", [movement],
    ))).rejects.toMatchObject({ code: '23514' });
    await asUser(userId, async () => runtimeClient.query(
      "UPDATE investment_movements SET status = 'reversed', reversed_at = clock_timestamp(), reversal_reason = 'Duplicate booking' WHERE id = $1", [movement],
    ));
    await expect(asUser(userId, async () => runtimeClient.query('DELETE FROM investment_movements WHERE id = $1', [movement])))
      .rejects.toMatchObject({ code: '42501' });
    const audits = await client.query<{ readonly actor_user_id: string; readonly previous_state: { status: string } | null; readonly subsequent_state: { status: string } }>(
      "SELECT actor_user_id, previous_state, subsequent_state FROM audit_events WHERE entity_type = 'investment_movements' AND entity_id = $1 ORDER BY created_at, id",
      [movement],
    );
    expect(audits.rows).toHaveLength(2);
    expect(audits.rows[1]).toMatchObject({ actor_user_id: userId, previous_state: { status: 'completed' }, subsequent_state: { status: 'reversed', reversal_reason: 'Duplicate booking' } });
  });
});
