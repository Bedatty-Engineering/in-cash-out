import { randomUUID } from 'node:crypto';

import { Client } from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { runMigrations } from '../src/migrate.js';

const databaseUrl = process.env['DATABASE_URL'];
if (databaseUrl === undefined) throw new Error('DATABASE_URL is required for isolated integration tests');
const databaseName = `close_carryover_${randomUUID().replaceAll('-', '')}`;
const testUrl = new URL(databaseUrl);
testUrl.pathname = `/${databaseName}`;
const admin = new Client({ connectionString: databaseUrl });
const setup = new Client({ connectionString: testUrl.toString() });
const runtimeUrl = new URL(testUrl);
runtimeUrl.username = 'app_runtime';
runtimeUrl.password = 'local-only-app-password';
const member = new Client({ connectionString: runtimeUrl.toString() });

const householdId = randomUUID();
const otherHouseholdId = randomUUID();
const userId = randomUUID();
const otherUserId = randomUUID();

async function ordinary(household: string, status: 'planned' | 'pending' | 'carried_over', competence = '2026-08'): Promise<string> {
  const result = await setup.query<{ id: string }>(
    `INSERT INTO transactions (household_id, type, description, amount_cents, accounting_period,
       due_date, status, responsible_party, payment_method)
     VALUES ($1, 'expense', 'Synthetic expense', 235, ($2 || '-01')::date,
       DATE '2026-08-17', $3, 'shared', 'pix') RETURNING id`, [household, competence, status],
  );
  return result.rows[0]!.id;
}

async function link(sourceId: string, childId: string, originalStatus: 'planned' | 'pending',
  provenance: { recurrenceId?: string; installmentId?: string } = {}, household = householdId) {
  return setup.query(
    `INSERT INTO transaction_carryovers (household_id, source_transaction_id, child_transaction_id,
       destination_competence, original_status, original_due_date, amount_cents,
       recurrence_occurrence_id, installment_occurrence_id, actor_user_id)
     VALUES ($1, $2, $3, DATE '2026-09-01', $4, DATE '2026-08-17', 235, $5, $6, $7) RETURNING id`,
    [household, sourceId, childId, originalStatus, provenance.recurrenceId ?? null,
      provenance.installmentId ?? null, userId],
  );
}

beforeAll(async () => {
  await admin.connect();
  await admin.query(`CREATE DATABASE "${databaseName}"`);
  await runMigrations({ databaseUrl: testUrl.toString(),
    migrationsDirectory: new URL('../migrations/', import.meta.url).pathname });
  await setup.connect();
  await member.connect();
  await setup.query('INSERT INTO households (id, name) VALUES ($1, $2), ($3, $4)',
    [householdId, 'Synthetic carryover household', otherHouseholdId, 'Other synthetic household']);
  await setup.query("INSERT INTO household_members (household_id, user_id, role) VALUES ($1, $2, 'member'), ($3, $4, 'member')",
    [householdId, userId, otherHouseholdId, otherUserId]);
});

afterAll(async () => {
  await member.end();
  await setup.end();
  await admin.query(`DROP DATABASE IF EXISTS "${databaseName}" WITH (FORCE)`);
  await admin.end();
});

describe('monthly close carryover schema', () => {
  it('stores one audited link per source and preserves the carried source state', async () => {
    const sourceId = await ordinary(householdId, 'planned');
    const childId = await ordinary(householdId, 'planned', '2026-09');
    await setup.query("UPDATE transactions SET status = 'carried_over' WHERE id = $1", [sourceId]);
    const created = await link(sourceId, childId, 'planned');
    expect(created.rowCount).toBe(1);
    expect((await setup.query("SELECT status FROM transactions WHERE id = $1", [sourceId])).rows[0]?.status).toBe('carried_over');
    expect((await setup.query("SELECT actor_user_id FROM audit_events WHERE entity_type = 'transaction_carryovers' AND entity_id = $1",
      [created.rows[0].id])).rows).toEqual([{ actor_user_id: null }]);
    await expect(link(sourceId, await ordinary(householdId, 'planned', '2026-09'), 'planned'))
      .rejects.toMatchObject({ code: '23505' });
    const competingSourceId = await ordinary(householdId, 'planned');
    await setup.query("UPDATE transactions SET status = 'carried_over' WHERE id = $1", [competingSourceId]);
    await expect(link(competingSourceId, childId, 'planned'))
      .rejects.toMatchObject({ code: '23505' });
    await expect(setup.query("UPDATE transactions SET status = 'pending' WHERE id = $1", [sourceId]))
      .rejects.toMatchObject({ code: '23514' });
    await expect(setup.query('DELETE FROM transaction_carryovers WHERE id = $1', [created.rows[0].id]))
      .rejects.toMatchObject({ code: '23514' });
  });

  it('rejects cross-household links and source or child terms that do not match', async () => {
    const sourceId = await ordinary(householdId, 'planned');
    const childId = await ordinary(otherHouseholdId, 'planned', '2026-09');
    await setup.query("UPDATE transactions SET status = 'carried_over' WHERE id = $1", [sourceId]);
    await expect(link(sourceId, childId, 'planned')).rejects.toMatchObject({ code: '23503' });
    const sameHouseholdChild = await ordinary(householdId, 'planned', '2026-09');
    await setup.query('UPDATE transactions SET amount_cents = 999 WHERE id = $1', [sameHouseholdChild]);
    await expect(link(sourceId, sameHouseholdChild, 'planned')).rejects.toMatchObject({ code: '23514' });
  });

  it('retains recurrence provenance without allocating a second recurrence slot', async () => {
    const sourceId = await ordinary(householdId, 'pending');
    const childId = await ordinary(householdId, 'pending', '2026-09');
    const rule = await setup.query<{ id: string }>(`INSERT INTO recurrence_rules
      (household_id, description, transaction_type, amount_cents, responsible_party, interval_unit, interval_count, start_date)
      VALUES ($1, 'Synthetic recurrence', 'expense', 235, 'shared', 'month', 1, DATE '2026-08-17') RETURNING id`, [householdId]);
    const occurrence = await setup.query<{ id: string }>(`INSERT INTO recurrence_occurrences
      (household_id, rule_id, occurrence_date, transaction_id)
      VALUES ($1, $2, DATE '2026-08-17', $3) RETURNING id`, [householdId, rule.rows[0]!.id, sourceId]);
    await setup.query("UPDATE transactions SET status = 'carried_over' WHERE id = $1", [sourceId]);
    await expect(link(sourceId, childId, 'pending')).rejects.toMatchObject({ code: '23514' });
    expect((await link(sourceId, childId, 'pending', { recurrenceId: occurrence.rows[0]!.id })).rowCount).toBe(1);
    expect((await setup.query('SELECT count(*)::integer AS count FROM recurrence_occurrences WHERE rule_id = $1',
      [rule.rows[0]!.id])).rows[0]?.count).toBe(1);
    const worker = new Client({ connectionString: testUrl.toString() });
    await worker.connect();
    try {
      const retry = await worker.query('SELECT public.create_recurrence_occurrence($1, DATE \'2026-08-17\') AS id',
        [rule.rows[0]!.id]);
      expect(retry.rows[0]?.id).toBeNull();
    } finally {
      await worker.end();
    }
  });

  it('retains installment provenance without allocating a second installment number', async () => {
    const sourceId = await ordinary(householdId, 'pending');
    const childId = await ordinary(householdId, 'pending', '2026-09');
    const plan = await setup.query<{ id: string }>(`INSERT INTO installment_plans
      (household_id, description, total_amount_cents, installment_count, purchase_date, first_due_date, responsible_party)
      VALUES ($1, 'Synthetic installment', 470, 2, DATE '2026-08-01', DATE '2026-08-17', 'shared') RETURNING id`, [householdId]);
    const occurrence = await setup.query<{ id: string }>(`INSERT INTO installment_occurrences
      (household_id, plan_id, installment_number, transaction_id)
      VALUES ($1, $2, 1, $3) RETURNING id`, [householdId, plan.rows[0]!.id, sourceId]);
    await setup.query("UPDATE transactions SET status = 'carried_over' WHERE id = $1", [sourceId]);
    await expect(link(sourceId, childId, 'pending')).rejects.toMatchObject({ code: '23514' });
    expect((await link(sourceId, childId, 'pending', { installmentId: occurrence.rows[0]!.id })).rowCount).toBe(1);
    expect((await setup.query('SELECT installment_number, transaction_id FROM installment_occurrences WHERE plan_id = $1',
      [plan.rows[0]!.id])).rows).toEqual([{ installment_number: 1, transaction_id: sourceId }]);
  });

  it('rejects an authenticated member impersonating the carryover actor', async () => {
    const sourceId = await ordinary(householdId, 'planned');
    const childId = await ordinary(householdId, 'planned', '2026-09');
    await setup.query("UPDATE transactions SET status = 'carried_over' WHERE id = $1", [sourceId]);
    await member.query('BEGIN');
    try {
      await member.query('SET LOCAL ROLE app_authenticated');
      await member.query("SELECT set_config('request.jwt.claim.sub', $1, true)", [userId]);
      await expect(member.query(`INSERT INTO transaction_carryovers
        (household_id, source_transaction_id, child_transaction_id, destination_competence,
         original_status, original_due_date, amount_cents, actor_user_id)
        VALUES ($1, $2, $3, DATE '2026-09-01', 'planned', DATE '2026-08-17', 235, $4)`,
      [householdId, sourceId, childId, otherUserId])).rejects.toMatchObject({ code: '42501' });
    } finally {
      await member.query('ROLLBACK');
    }
  });

  it('allows household members to read only their own links', async () => {
    const sourceId = await ordinary(householdId, 'planned');
    const childId = await ordinary(householdId, 'planned', '2026-09');
    await setup.query("UPDATE transactions SET status = 'carried_over' WHERE id = $1", [sourceId]);
    await link(sourceId, childId, 'planned');
    await member.query('BEGIN');
    try {
      await member.query('SET LOCAL ROLE app_authenticated');
      await member.query("SELECT set_config('request.jwt.claim.sub', $1, true)", [otherUserId]);
      expect((await member.query('SELECT id FROM transaction_carryovers WHERE source_transaction_id = $1', [sourceId])).rows).toHaveLength(0);
      await member.query("SELECT set_config('request.jwt.claim.sub', $1, true)", [userId]);
      expect((await member.query('SELECT id FROM transaction_carryovers WHERE source_transaction_id = $1', [sourceId])).rows).toHaveLength(1);
    } finally {
      await member.query('ROLLBACK');
    }
  });
});
