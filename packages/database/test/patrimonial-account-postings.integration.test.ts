import { randomUUID } from 'node:crypto';

import { Client } from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { runMigrations } from '../src/migrate.js';

const databaseUrl = process.env['DATABASE_URL'];
if (databaseUrl === undefined) throw new Error('DATABASE_URL is required');
const databaseName = `patrimonial_postings_test_${randomUUID().replaceAll('-', '')}`;
const testUrl = new URL(databaseUrl);
testUrl.pathname = `/${databaseName}`;
const admin = new Client({ connectionString: databaseUrl });
const client = new Client({ connectionString: testUrl.toString() });
const quote = (value: string) => `"${value.replaceAll('"', '""')}"`;

async function fixture() {
  const household = randomUUID();
  await client.query('INSERT INTO households (id, name) VALUES ($1, $2)', [household, 'Synthetic household']);
  const account = async (balanceClass = 'asset', openingDate = '2026-01-31') => {
    const id = randomUUID();
    await client.query('INSERT INTO accounts (id, household_id, name, type, balance_class) VALUES ($1, $2, $3, $4, $5)', [id, household, 'Synthetic account', 'checking', balanceClass]);
    await client.query('INSERT INTO account_opening_snapshots (household_id, account_id, balance_cents, as_of_date, actor_user_id) VALUES ($1, $2, 1000, $3, $4)', [household, id, openingDate, randomUUID()]);
    return id;
  };
  return { household, asset: await account(), account };
}

async function postings(sourceType: string, sourceId: string) {
  return (await client.query<{ id: string; account_id: string; amount_cents: string; reversal_of: string | null }>(
    'SELECT id, account_id, amount_cents::text, reversal_of FROM account_postings WHERE source_type = $1 AND source_id = $2 ORDER BY source_revision',
    [sourceType, sourceId],
  )).rows;
}

beforeAll(async () => {
  await admin.connect();
  await admin.query(`CREATE DATABASE ${quote(databaseName)}`);
  await runMigrations({ databaseUrl: testUrl.toString(), migrationsDirectory: new URL('../migrations/', import.meta.url).pathname });
  await client.connect();
});
afterAll(async () => {
  await client.end();
  await admin.query(`DROP DATABASE IF EXISTS ${quote(databaseName)} WITH (FORCE)`);
  await admin.end();
});

describe('patrimonial account postings', () => {
  it('posts completed Vault movements once, skips plans, and reverses the exact posting', async () => {
    const f = await fixture();
    const planned = (await client.query<{ id: string }>(`INSERT INTO vault_movements (household_id, description, direction, amount_cents, movement_date, status) VALUES ($1, 'Plan', 'contribution', 200, DATE '2026-02-15', 'planned') RETURNING id`, [f.household])).rows[0]!.id;
    expect(await postings('vault_movement', planned)).toHaveLength(0);
    await client.query("UPDATE vault_movements SET status = 'completed', account_id = $2, completed_at = clock_timestamp() WHERE id = $1", [planned, f.asset]);
    await client.query("UPDATE vault_movements SET description = 'Plan corrected' WHERE id = $1", [planned]);
    let rows = await postings('vault_movement', planned);
    expect(rows.map((row) => row.amount_cents)).toEqual(['-200']);
    await client.query("UPDATE vault_movements SET status = 'reversed', reversed_at = clock_timestamp(), reversal_reason = 'Correction' WHERE id = $1", [planned]);
    rows = await postings('vault_movement', planned);
    expect(rows.map((row) => row.amount_cents)).toEqual(['-200', '200']);
    expect(rows[1]!.reversal_of).toBe(rows[0]!.id);
    await client.query("UPDATE vault_movements SET status = 'reversed' WHERE id = $1", [planned]);
    expect(await postings('vault_movement', planned)).toHaveLength(2);
    const withdrawal = (await client.query<{ id: string }>(`INSERT INTO vault_movements (household_id, description, direction, amount_cents, movement_date, status, account_id, completed_at) VALUES ($1, 'Withdrawal', 'withdrawal', 75, DATE '2026-02-16', 'completed', $2, clock_timestamp()) RETURNING id`, [f.household, f.asset])).rows[0]!.id;
    expect((await postings('vault_movement', withdrawal))[0]!.amount_cents).toBe('75');
  });

  it('posts loan advance and repayment, then compensates each cancellation or reversal', async () => {
    const f = await fixture();
    const advance = (await client.query<{ id: string }>(`INSERT INTO fund_pix_advances (household_id, description, counterparty_name, principal_cents, advance_date, due_date, source_account_id) VALUES ($1, 'Loan', 'Synthetic person', 300, DATE '2026-02-10', DATE '2026-03-10', $2) RETURNING id`, [f.household, f.asset])).rows[0]!.id;
    expect((await postings('fund_pix_advance', advance))[0]!.amount_cents).toBe('-300');
    const repayment = (await client.query<{ id: string }>(`INSERT INTO fund_pix_repayments (household_id, advance_id, amount_cents, destination_account_id, paid_at) VALUES ($1, $2, 100, $3, TIMESTAMPTZ '2026-02-20 12:00:00+00') RETURNING id`, [f.household, advance, f.asset])).rows[0]!.id;
    expect((await postings('fund_pix_repayment', repayment))[0]!.amount_cents).toBe('100');
    expect(await postings('fund_pix_advance', advance)).toHaveLength(1);
    await client.query("UPDATE fund_pix_repayments SET status = 'reversed', reversed_at = clock_timestamp(), reversal_reason = 'Correction' WHERE id = $1", [repayment]);
    const repaymentPosts = await postings('fund_pix_repayment', repayment);
    expect(repaymentPosts.map((row) => row.amount_cents)).toEqual(['100', '-100']);
    expect(repaymentPosts[1]!.reversal_of).toBe(repaymentPosts[0]!.id);
    await client.query("UPDATE fund_pix_advances SET status = 'cancelled', cancelled_at = clock_timestamp(), cancellation_reason = 'Correction' WHERE id = $1", [advance]);
    const advancePosts = await postings('fund_pix_advance', advance);
    expect(advancePosts.map((row) => row.amount_cents)).toEqual(['-300', '300']);
    expect(advancePosts[1]!.reversal_of).toBe(advancePosts[0]!.id);
    expect((await client.query('SELECT id FROM transactions WHERE household_id = $1', [f.household])).rows).toHaveLength(0);
  });

  it('posts investment cash movements but not valuation adjustments', async () => {
    const f = await fixture();
    await client.query("INSERT INTO investment_openings (household_id, as_of_date, balance_cents) VALUES ($1, DATE '2026-01-31', 500)", [f.household]);
    const contribution = (await client.query<{ id: string }>(`INSERT INTO investment_movements (household_id, kind, amount_cents, movement_date, reason, investment_name, source_account_id) VALUES ($1, 'contribution', 200, DATE '2026-02-10', 'Contribution', 'Synthetic product', $2) RETURNING id`, [f.household, f.asset])).rows[0]!.id;
    expect((await postings('investment_movement', contribution))[0]!.amount_cents).toBe('-200');
    const adjustment = (await client.query<{ id: string }>(`INSERT INTO investment_movements (household_id, kind, amount_cents, movement_date, reason) VALUES ($1, 'valuation_adjustment', 50, DATE '2026-02-11', 'Valuation') RETURNING id`, [f.household])).rows[0]!.id;
    expect(await postings('investment_movement', adjustment)).toHaveLength(0);
    const withdrawal = (await client.query<{ id: string }>(`INSERT INTO investment_movements (household_id, kind, amount_cents, movement_date, reason, destination_account_id) VALUES ($1, 'withdrawal', 100, DATE '2026-02-12', 'Withdrawal', $2) RETURNING id`, [f.household, f.asset])).rows[0]!.id;
    expect((await postings('investment_movement', withdrawal))[0]!.amount_cents).toBe('100');
    await client.query("UPDATE investment_movements SET status = 'reversed', reversed_at = clock_timestamp(), reversal_reason = 'Correction' WHERE id = $1", [withdrawal]);
    const withdrawalPosts = await postings('investment_movement', withdrawal);
    expect(withdrawalPosts.map((row) => row.amount_cents)).toEqual(['100', '-100']);
    expect(withdrawalPosts[1]!.reversal_of).toBe(withdrawalPosts[0]!.id);
  });

  it('rejects loan and Investment cash dates on the linked account opening day', async () => {
    const f = await fixture();
    await client.query("INSERT INTO investment_openings (household_id, as_of_date, balance_cents) VALUES ($1, DATE '2026-01-30', 500)", [f.household]);
    await expect(client.query(`INSERT INTO fund_pix_advances (household_id, description, counterparty_name, principal_cents, advance_date, due_date, source_account_id) VALUES ($1, 'Boundary loan', 'Synthetic person', 100, DATE '2026-01-31', DATE '2026-03-01', $2)`, [f.household, f.asset])).rejects.toMatchObject({ code: '23514' });
    const advance = (await client.query<{ id: string }>(`INSERT INTO fund_pix_advances (household_id, description, counterparty_name, principal_cents, advance_date, due_date, source_account_id) VALUES ($1, 'Later loan', 'Synthetic person', 100, DATE '2026-02-01', DATE '2026-03-01', $2) RETURNING id`, [f.household, f.asset])).rows[0]!.id;
    await expect(client.query(`INSERT INTO fund_pix_repayments (household_id, advance_id, amount_cents, destination_account_id, paid_at) VALUES ($1, $2, 50, $3, TIMESTAMPTZ '2026-01-31 12:00:00+00')`, [f.household, advance, f.asset])).rejects.toMatchObject({ code: '23514' });
    await expect(client.query(`INSERT INTO investment_movements (household_id, kind, amount_cents, movement_date, reason, investment_name, source_account_id) VALUES ($1, 'contribution', 50, DATE '2026-01-31', 'Boundary', 'Synthetic product', $2)`, [f.household, f.asset])).rejects.toMatchObject({ code: '23514' });
    await expect(client.query(`INSERT INTO investment_movements (household_id, kind, amount_cents, movement_date, reason, destination_account_id) VALUES ($1, 'withdrawal', 50, DATE '2026-01-31', 'Boundary', $2)`, [f.household, f.asset])).rejects.toMatchObject({ code: '23514' });
    expect((await client.query('SELECT id FROM fund_pix_repayments WHERE household_id = $1', [f.household])).rows).toHaveLength(0);
    expect((await client.query('SELECT id FROM investment_movements WHERE household_id = $1', [f.household])).rows).toHaveLength(0);
  });

  it('rejects unverified, inactive, wrong-class, cross-household, and pre-opening effects atomically', async () => {
    const f = await fixture();
    const other = await fixture();
    const card = await f.account('credit_card_liability');
    const later = await f.account('asset', '2026-02-15');
    const unverified = randomUUID();
    await client.query("INSERT INTO accounts (id, household_id, name, type, balance_class) VALUES ($1, $2, 'Unverified', 'checking', 'asset')", [unverified, f.household]);
    const vault = (account: string, date: string) => client.query(
      `INSERT INTO vault_movements (household_id, description, direction, amount_cents, movement_date, status, account_id, completed_at) VALUES ($1, 'Synthetic movement', 'contribution', 100, $2::date, 'completed', $3, clock_timestamp())`,
      [f.household, date, account],
    );
    for (const account of [card, unverified]) await expect(vault(account, '2026-02-15')).rejects.toMatchObject({ code: '23514' });
    await expect(vault(other.asset, '2026-02-15')).rejects.toMatchObject({ code: '23503' });
    await expect(vault(later, '2026-02-15')).rejects.toMatchObject({ code: '23514' });
    await expect(vault(f.asset, '2026-01-31')).rejects.toMatchObject({ code: '23514' });
    await client.query('UPDATE accounts SET active = false WHERE id = $1', [f.asset]);
    await expect(vault(f.asset, '2026-02-15')).rejects.toMatchObject({ code: '23514' });
    expect((await client.query('SELECT id FROM vault_movements WHERE household_id = $1', [f.household])).rows).toHaveLength(0);
    expect((await client.query('SELECT id FROM account_postings WHERE household_id = $1', [f.household])).rows).toHaveLength(0);
  });

  it('does not allow a completed Vault movement to leave its posted state without reversal', async () => {
    const f = await fixture();
    const id = (await client.query<{ id: string }>(`INSERT INTO vault_movements (household_id, description, direction, amount_cents, movement_date, status, account_id, completed_at) VALUES ($1, 'Reserve', 'contribution', 100, DATE '2026-02-15', 'completed', $2, clock_timestamp()) RETURNING id`, [f.household, f.asset])).rows[0]!.id;
    await expect(client.query("UPDATE vault_movements SET status = 'cancelled', completed_at = NULL WHERE id = $1", [id])).rejects.toMatchObject({ code: '23514' });
    expect((await postings('vault_movement', id)).map((row) => row.amount_cents)).toEqual(['-100']);
  });
});
