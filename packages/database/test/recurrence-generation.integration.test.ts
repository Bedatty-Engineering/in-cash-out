import { randomUUID } from 'node:crypto';

import { Client } from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { runMigrations } from '../src/migrate.js';

const databaseUrl = process.env['DATABASE_URL'];
if (databaseUrl === undefined) throw new Error('DATABASE_URL is required for recurrence generation integration tests');

const databaseName = `recurrence_generation_${randomUUID().replaceAll('-', '')}`;
const testDatabaseUrl = new URL(databaseUrl);
testDatabaseUrl.pathname = `/${databaseName}`;
const adminClient = new Client({ connectionString: databaseUrl });
const client = new Client({ connectionString: testDatabaseUrl.toString() });
const workerDatabaseUrl = new URL(testDatabaseUrl);
workerDatabaseUrl.username = 'app_worker';
workerDatabaseUrl.password = 'local-only-worker-password';
const workerClient = new Client({ connectionString: workerDatabaseUrl.toString() });

function quoteIdentifier(identifier: string): string {
  return `"${identifier.replaceAll('"', '""')}"`;
}

beforeAll(async () => {
  await adminClient.connect();
  await adminClient.query(`CREATE DATABASE ${quoteIdentifier(databaseName)}`);
  await runMigrations({
    databaseUrl: testDatabaseUrl.toString(),
    migrationsDirectory: new URL('../migrations/', import.meta.url).pathname,
  });
  await client.connect();
  await workerClient.connect();
});

afterAll(async () => {
  await client.end();
  await workerClient.end();
  await adminClient.query(`DROP DATABASE IF EXISTS ${quoteIdentifier(databaseName)} WITH (FORCE)`);
  await adminClient.end();
});

describe('recurrence generation database functions', () => {
  it('creates variable expense forecasts at the three-month average, including zero', async () => {
    const household = await client.query<{ readonly id: string }>(
      "INSERT INTO households (name) VALUES ('Sample variable recurrence household') RETURNING id",
    );
    const rule = await client.query<{ readonly id: string }>(
      `INSERT INTO recurrence_rules
        (household_id, description, transaction_type, amount_cents, amount_mode, responsible_party,
         interval_unit, interval_count, start_date)
       VALUES ($1, 'Variable utility', 'expense', 0, 'average', 'shared', 'month', 1, DATE '2026-10-15')
       RETURNING id`, [household.rows[0]?.id],
    );

    await expect(workerClient.query<{ readonly amount_cents: number }>(
      'SELECT public.average_recent_paid_expense($1, $2, $3)::integer AS amount_cents',
      [household.rows[0]?.id, 'Variable utility', 'shared'],
    )).resolves.toMatchObject({ rows: [{ amount_cents: 0 }] });

    const generated = await workerClient.query<{ readonly transaction_id: string }>(
      "SELECT public.create_recurrence_occurrence($1, DATE '2026-10-15') AS transaction_id",
      [rule.rows[0]?.id],
    );
    const transaction = await client.query<{ readonly amount_cents: number; readonly status: string }>(
      'SELECT amount_cents::integer AS amount_cents, status FROM transactions WHERE id = $1', [generated.rows[0]?.transaction_id],
    );
    expect(transaction.rows[0]).toEqual({ amount_cents: 0, status: 'planned' });
    await expect(workerClient.query(
      "SELECT public.promote_due_recurrence_occurrences(DATE '2026-10-15')",
    )).resolves.toMatchObject({ rowCount: 1 });
    await expect(client.query(
      "UPDATE transactions SET status = 'paid', settled_at = clock_timestamp() WHERE id = $1",
      [generated.rows[0]?.transaction_id],
    )).rejects.toMatchObject({ code: '23514' });
  });

  it('does not create or promote recurrence rows in a closed competence', async () => {
    const household = await client.query<{ readonly id: string }>(
      "INSERT INTO households (name) VALUES ('Sample closed recurrence household') RETURNING id",
    );
    const householdId = household.rows[0]!.id;
    const member = await client.query<{ readonly user_id: string }>(
      "INSERT INTO household_members (household_id, user_id, role) VALUES ($1, gen_random_uuid(), 'member') RETURNING user_id",
      [householdId],
    );
    const memberId = member.rows[0]!.user_id;
    await client.query("SELECT set_config('request.jwt.claim.sub', $1, false)", [memberId]);
    await client.query(
      `INSERT INTO monthly_close_revisions (household_id, competence, revision, snapshot, closed_by)
       VALUES ($1, DATE '2026-08-01', 1, '{}'::jsonb, $2)`, [householdId, memberId],
    );
    const rule = await client.query<{ readonly id: string }>(
      `INSERT INTO recurrence_rules
        (household_id, description, transaction_type, amount_cents, responsible_party,
         interval_unit, interval_count, start_date)
       VALUES ($1, 'Sample closed recurring expense', 'expense', 100, 'shared', 'month', 1, DATE '2026-08-01')
       RETURNING id`, [householdId],
    );

    await expect(workerClient.query(
      "SELECT public.create_recurrence_occurrence($1, DATE '2026-08-01')", [rule.rows[0]?.id],
    )).rejects.toMatchObject({ code: 'P0002' });
    const created = await client.query<{ readonly id: string }>(
      `INSERT INTO transactions (household_id, type, description, amount_cents, accounting_period,
         due_date, status, responsible_party)
       VALUES ($1, 'expense', 'Sample closed planned occurrence', 100, DATE '2026-08-01', DATE '2026-08-01', 'planned', 'shared')
       RETURNING id`, [householdId],
    );
    await client.query(
      `INSERT INTO recurrence_occurrences (household_id, rule_id, occurrence_date, transaction_id)
       VALUES ($1, $2, DATE '2026-08-01', $3)`, [householdId, rule.rows[0]?.id, created.rows[0]?.id],
    );
    await expect(workerClient.query<{ readonly transaction_id: string | null }>(
      "SELECT public.create_recurrence_occurrence($1, DATE '2026-08-01') AS transaction_id", [rule.rows[0]?.id],
    )).resolves.toMatchObject({ rows: [{ transaction_id: null }] });
    const openHousehold = await client.query<{ readonly id: string }>(
      "INSERT INTO households (name) VALUES ('Sample open recurrence household') RETURNING id",
    );
    const openRule = await client.query<{ readonly id: string }>(
      `INSERT INTO recurrence_rules
        (household_id, description, transaction_type, amount_cents, responsible_party,
         interval_unit, interval_count, start_date)
       VALUES ($1, 'Sample open recurring expense', 'expense', 100, 'shared', 'month', 1, DATE '2026-08-01')
       RETURNING id`, [openHousehold.rows[0]?.id],
    );
    await expect(workerClient.query<{ readonly transaction_id: string | null }>(
      "SELECT public.create_recurrence_occurrence($1, DATE '2026-08-01') AS transaction_id",
      [openRule.rows[0]?.id],
    )).resolves.toMatchObject({ rows: [{ transaction_id: expect.any(String) }] });
    await expect(workerClient.query<{ readonly promoted_count: number; readonly skipped_closed_count: number }>(
      "SELECT * FROM public.promote_due_recurrence_occurrences_detailed(DATE '2026-08-01')",
    )).resolves.toMatchObject({ rows: [{ promoted_count: 1, skipped_closed_count: 1 }] });
    expect((await client.query<{ readonly status: string }>(
      'SELECT status FROM transactions WHERE id = $1', [created.rows[0]?.id],
    )).rows[0]?.status).toBe('planned');
  });

  it('creates one planned occurrence per rule date and promotes only untouched occurrences', async () => {
    const household = await client.query<{ readonly id: string }>(
      "INSERT INTO households (name) VALUES ('Sample recurrence generation household') RETURNING id",
    );
    const rule = await client.query<{ readonly id: string }>(
      `INSERT INTO recurrence_rules
        (household_id, description, transaction_type, amount_cents, responsible_party,
         interval_unit, interval_count, start_date, end_date)
       VALUES ($1, 'Sample monthly utility', 'expense', 12500, 'shared', 'month', 1,
         DATE '2026-01-31', DATE '2026-12-31') RETURNING id`,
      [household.rows[0]?.id],
    );
    const ruleId = rule.rows[0]!.id;

    await expect(
      workerClient.query('SELECT count(*) FROM recurrence_rules'),
    ).rejects.toMatchObject({ code: '42501' });
    await expect(
      workerClient.query<{ readonly interval_unit: string; readonly interval_count: number }>(
        'SELECT interval_unit, interval_count FROM public.list_active_recurrence_rules() WHERE id = $1',
        [ruleId],
      ),
    ).resolves.toMatchObject({ rows: [{ interval_unit: 'month', interval_count: 1 }] });

    await expect(workerClient.query(
      "SELECT public.create_recurrence_occurrence($1, DATE '2026-10-30')",
      [ruleId],
    )).rejects.toMatchObject({ code: 'P0001' });

    const first = await workerClient.query<{ readonly transaction_id: string | null }>(
      'SELECT public.create_recurrence_occurrence($1, DATE \'2026-09-30\') AS transaction_id',
      [ruleId],
    );
    expect(first.rows[0]?.transaction_id).toEqual(expect.any(String));
    const duplicate = await workerClient.query<{ readonly transaction_id: string | null }>(
      'SELECT public.create_recurrence_occurrence($1, DATE \'2026-09-30\') AS transaction_id',
      [ruleId],
    );
    expect(duplicate.rows[0]?.transaction_id).toBeNull();

    await client.query(
      `UPDATE recurrence_occurrences SET individually_edited_at = clock_timestamp()
       WHERE household_id = $1 AND rule_id = $2 AND occurrence_date = DATE '2026-09-30'`,
      [household.rows[0]?.id, ruleId],
    );
    const promoted = await workerClient.query<{ readonly promoted_count: number }>(
      'SELECT public.promote_due_recurrence_occurrences(DATE \'2026-09-01\') AS promoted_count',
    );
    expect(promoted.rows[0]?.promoted_count).toBe(0);

    const transaction = await client.query<{ readonly status: string; readonly accounting_period: string }>(
      `SELECT status, accounting_period::text FROM transactions WHERE id = $1`,
      [first.rows[0]?.transaction_id],
    );
    expect(transaction.rows[0]).toEqual({ status: 'planned', accounting_period: '2026-09-01' });

    await client.query(
      `UPDATE recurrence_occurrences SET individually_edited_at = NULL
       WHERE household_id = $1 AND rule_id = $2 AND occurrence_date = DATE '2026-09-30'`,
      [household.rows[0]?.id, ruleId],
    );
    await expect(workerClient.query(
      'SELECT public.promote_due_recurrence_occurrences(DATE \'2026-09-01\')',
    )).resolves.toMatchObject({ rowCount: 1 });
    const audit = await client.query<{ readonly count: string }>(
      `SELECT count(*)::text AS count FROM audit_events
       WHERE entity_type = 'transactions' AND entity_id = $1`,
      [first.rows[0]?.transaction_id],
    );
    expect(audit.rows[0]?.count).toBe('2');
  });

  it('locks candidate transactions before acquiring competence locks during promotion', async () => {
    const household = await client.query<{ readonly id: string }>(
      "INSERT INTO households (name) VALUES ('Sample recurrence promotion lock household') RETURNING id",
    );
    const householdId = household.rows[0]!.id;
    const rule = await client.query<{ readonly id: string }>(
      `INSERT INTO recurrence_rules
        (household_id, description, transaction_type, amount_cents, responsible_party,
         interval_unit, interval_count, start_date)
       VALUES ($1, 'Sample locked promotion', 'expense', 100, 'shared', 'month', 1, DATE '2026-08-01')
       RETURNING id`, [householdId],
    );
    const occurrence = await workerClient.query<{ readonly transaction_id: string }>(
      `SELECT public.create_recurrence_occurrence($1, DATE '2026-08-01') AS transaction_id`, [rule.rows[0]?.id],
    );
    const transactionId = occurrence.rows[0]!.transaction_id;
    const workerPid = (await workerClient.query<{ readonly pid: number }>('SELECT pg_backend_pid() AS pid')).rows[0]!.pid;
    const competenceLock = `monthly-close:${householdId}:2026-08`;
    await client.query('BEGIN');
    let transactionOpen = true;
    let waitingOnTransaction = false;
    let competenceLockAvailable = false;
    try {
      await client.query('SELECT id FROM transactions WHERE id = $1 FOR UPDATE', [transactionId]);
      const promotion = workerClient.query<{ readonly promoted_count: number; readonly skipped_closed_count: number }>(
        "SELECT * FROM public.promote_due_recurrence_occurrences_detailed(DATE '2026-08-01')",
      );
      const deadline = Date.now() + 5_000;
      while (Date.now() < deadline) {
        const activity = await client.query<{ readonly wait_event_type: string | null }>(
          'SELECT wait_event_type FROM pg_stat_activity WHERE pid = $1', [workerPid],
        );
        if (activity.rows[0]?.wait_event_type === 'Lock') { waitingOnTransaction = true; break; }
        await new Promise((resolve) => setTimeout(resolve, 10));
      }
      const lockResult = await client.query<{ readonly acquired: boolean }>(
        'SELECT pg_try_advisory_xact_lock(hashtextextended($1, 0)) AS acquired', [competenceLock],
      );
      competenceLockAvailable = lockResult.rows[0]?.acquired === true;
      await client.query('ROLLBACK');
      transactionOpen = false;
      const promoted = await promotion;
      expect(waitingOnTransaction).toBe(true);
      expect(competenceLockAvailable).toBe(true);
      expect(promoted.rows[0]?.promoted_count).toBe(1);
    } finally {
      if (transactionOpen) await client.query('ROLLBACK');
    }
    await expect(client.query<{ readonly status: string }>(
      'SELECT status FROM transactions WHERE id = $1', [transactionId],
    )).resolves.toMatchObject({ rows: [{ status: 'pending' }] });
  });

  it('rejects dates beyond a rule end and does not generate paused rules', async () => {
    const household = await client.query<{ readonly id: string }>(
      "INSERT INTO households (name) VALUES ('Sample bounded recurrence household') RETURNING id",
    );
    const rule = await client.query<{ readonly id: string }>(
      `INSERT INTO recurrence_rules
        (household_id, description, transaction_type, amount_cents, responsible_party,
         interval_unit, interval_count, start_date, end_date, status)
       VALUES ($1, 'Sample paused recurrence', 'expense', 2500, 'shared', 'week', 1,
         DATE '2026-09-01', DATE '2026-09-30', 'paused') RETURNING id`,
      [household.rows[0]?.id],
    );
    await expect(workerClient.query(
      "SELECT public.create_recurrence_occurrence($1, DATE '2026-10-01')",
      [rule.rows[0]?.id],
    )).resolves.toMatchObject({ rows: [{ create_recurrence_occurrence: null }] });
    const other = await client.query<{ readonly id: string }>(
      `INSERT INTO recurrence_rules
        (household_id, description, transaction_type, amount_cents, responsible_party,
         interval_unit, interval_count, start_date, end_date)
       VALUES ($1, 'Sample ended recurrence', 'expense', 2500, 'shared', 'week', 1,
         DATE '2026-09-01', DATE '2026-09-30') RETURNING id`,
      [household.rows[0]?.id],
    );
    await expect(workerClient.query(
      "SELECT public.create_recurrence_occurrence($1, DATE '2026-10-01')",
      [other.rows[0]?.id],
    )).rejects.toMatchObject({ code: 'P0001' });
  });
});
