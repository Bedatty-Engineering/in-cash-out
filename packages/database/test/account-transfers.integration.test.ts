import { randomUUID } from 'node:crypto';

import { Client } from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { runMigrations } from '../src/migrate.js';

const databaseUrl = process.env['DATABASE_URL'];
if (databaseUrl === undefined) throw new Error('DATABASE_URL is required');
const databaseName = `account_transfers_test_${randomUUID().replaceAll('-', '')}`;
const testUrl = new URL(databaseUrl);
testUrl.pathname = `/${databaseName}`;
const admin = new Client({ connectionString: databaseUrl });
const client = new Client({ connectionString: testUrl.toString() });
function quote(value: string): string { return `"${value.replaceAll('"', '""')}"`; }

async function fixture() {
  const householdId = randomUUID();
  await client.query('INSERT INTO households (id, name) VALUES ($1, $2)', [householdId, 'Synthetic transfer household']);
  async function account(balanceClass: string, openingDate = '2026-01-31') {
    const result = await client.query<{ id: string }>(
      'INSERT INTO accounts (household_id, name, type, balance_class) VALUES ($1, $2, $3, $4) RETURNING id',
      [householdId, 'Synthetic account', balanceClass, balanceClass],
    );
    const id = result.rows[0]!.id;
    await client.query('INSERT INTO account_opening_snapshots (household_id, account_id, balance_cents, as_of_date, actor_user_id) VALUES ($1, $2, 1000, $3, $4)', [householdId, id, openingDate, randomUUID()]);
    return id;
  }
  const source = await account('asset');
  const destination = await account('asset');
  const card = await account('credit_card_liability');
  return { householdId, source, destination, card, account };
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

describe('paired account transfers', () => {
  it('records both legs of a paid transfer even when it predates both opening snapshots', async () => {
    const f = await fixture();
    const transfer = await client.query<{ id: string }>(
      `INSERT INTO account_transfers (household_id, kind, description, amount_cents, competence, effective_date, status, source_account_id, destination_account_id)
       VALUES ($1, 'asset_transfer', 'Historical transfer', 250, DATE '2026-01-01', DATE '2026-01-20', 'paid', $2, $3) RETURNING id`,
      [f.householdId, f.source, f.destination],
    );
    const transferId = transfer.rows[0]!.id;
    const postings = await client.query<{ account_id: string; amount_cents: string }>(
      'SELECT account_id, amount_cents::text FROM account_postings WHERE source_type = $1 AND source_id = $2 ORDER BY source_leg',
      ['account_transfer', transferId],
    );
    expect(postings.rows).toEqual([
      { account_id: f.destination, amount_cents: '250' },
      { account_id: f.source, amount_cents: '-250' },
    ]);

    await client.query("UPDATE account_transfers SET status = 'cancelled', reversal_reason = 'Correction' WHERE id = $1", [transferId]);
    const reversed = await client.query<{ account_id: string; net_cents: string }>(
      `SELECT account_id, sum(amount_cents)::text AS net_cents FROM account_postings
       WHERE source_type = $1 AND source_id = $2 GROUP BY account_id ORDER BY account_id`,
      ['account_transfer', transferId],
    );
    expect(reversed.rows).toHaveLength(2);
    expect(reversed.rows.every(({ net_cents }) => net_cents === '0')).toBe(true);
  });

  it('posts both transfer legs when only one opening snapshot is later than the transfer', async () => {
    const f = await fixture();
    const laterDestination = await f.account('asset', '2026-02-15');
    const transfer = await client.query<{ id: string }>(
      `INSERT INTO account_transfers (household_id, kind, description, amount_cents, competence, effective_date, status, source_account_id, destination_account_id)
       VALUES ($1, 'asset_transfer', 'Between snapshots', 250, DATE '2026-02-01', DATE '2026-02-15', 'paid', $2, $3) RETURNING id`,
      [f.householdId, f.source, laterDestination],
    );
    const postings = await client.query<{ account_id: string; amount_cents: string }>(
      'SELECT account_id, amount_cents::text FROM account_postings WHERE source_type = $1 AND source_id = $2 ORDER BY source_leg', ['account_transfer', transfer.rows[0]!.id],
    );
    expect(postings.rows).toEqual([
      { account_id: laterDestination, amount_cents: '250' },
      { account_id: f.source, amount_cents: '-250' },
    ]);
  });

  it('posts the signed pair once and reverses both exactly once without an ordinary expense', async () => {
    const f = await fixture();
    await client.query(
      `INSERT INTO transactions
         (household_id, type, description, amount_cents, accounting_period, status, settled_at, responsible_party, account_id, payment_method)
       VALUES ($1, 'expense', 'Synthetic card purchase', 500, DATE '2026-02-01', 'paid', TIMESTAMPTZ '2026-02-10 12:00:00+00', 'shared', $2, 'credit_card')`,
      [f.householdId, f.card],
    );
    const result = await client.query<{ id: string }>(
      `INSERT INTO account_transfers (household_id, kind, description, amount_cents, competence, effective_date, status, source_account_id, destination_account_id)
       VALUES ($1, 'card_payment', 'Card bill', 250, DATE '2026-02-01', DATE '2026-02-15', 'paid', $2, $3) RETURNING id`,
      [f.householdId, f.source, f.card],
    );
    const id = result.rows[0]!.id;
    await client.query("UPDATE account_transfers SET status = 'paid' WHERE id = $1", [id]);
    let postings = await client.query<{ account_id: string; amount_cents: string; reversal_of: string | null; id: string }>(
      'SELECT id, account_id, amount_cents::text, reversal_of FROM account_postings WHERE source_type = $1 AND source_id = $2 ORDER BY source_revision, source_leg',
      ['account_transfer', id],
    );
    expect(postings.rows.map(({ account_id, amount_cents }) => ({ account_id, amount_cents }))).toEqual([
      { account_id: f.card, amount_cents: '-250' }, { account_id: f.source, amount_cents: '-250' },
    ]);
    await client.query("UPDATE account_transfers SET status = 'cancelled', reversal_reason = 'Correction' WHERE id = $1", [id]);
    await client.query("UPDATE account_transfers SET status = 'cancelled' WHERE id = $1", [id]);
    postings = await client.query('SELECT id, account_id, amount_cents::text, reversal_of FROM account_postings WHERE source_type = $1 AND source_id = $2 ORDER BY source_revision, source_leg', ['account_transfer', id]);
    expect(postings.rows.map((row) => row.amount_cents)).toEqual(['-250', '-250', '250', '250']);
    expect(postings.rows[2]!.reversal_of).toBe(postings.rows[0]!.id);
    expect(postings.rows[3]!.reversal_of).toBe(postings.rows[1]!.id);
    const ordinary = await client.query<{ amount_cents: string }>(
      "SELECT COALESCE(sum(amount_cents), 0)::text AS amount_cents FROM transactions WHERE household_id = $1 AND type = 'expense' AND status = 'paid'", [f.householdId],
    );
    expect(ordinary.rows[0]?.amount_cents).toBe('500');
  });

  it('permanently removes a transfer and its paired postings and audit history', async () => {
    const f = await fixture();
    const actor = randomUUID();
    await client.query("INSERT INTO household_members (household_id, user_id, role) VALUES ($1, $2, 'member')", [f.householdId, actor]);
    await client.query("SELECT set_config('request.jwt.claim.sub', $1, false)", [actor]);
    const transfer = await client.query<{ id: string }>(
      `INSERT INTO account_transfers (household_id, kind, description, amount_cents, competence, effective_date, status, source_account_id, destination_account_id)
       VALUES ($1, 'asset_transfer', 'Remove permanently', 250, DATE '2026-02-01', DATE '2026-02-15', 'paid', $2, $3) RETURNING id`,
      [f.householdId, f.source, f.destination],
    );
    const id = transfer.rows[0]!.id;
    const removed = await client.query<{ removed: boolean }>(
      'SELECT public.permanently_delete_account_transfer($1, $2) AS removed', [f.householdId, id],
    );

    expect(removed.rows[0]?.removed).toBe(true);
    expect((await client.query('SELECT id FROM account_transfers WHERE id = $1', [id])).rows).toHaveLength(0);
    expect((await client.query("SELECT id FROM account_postings WHERE source_type = 'account_transfer' AND source_id = $1", [id])).rows).toHaveLength(0);
    expect((await client.query("SELECT id FROM audit_events WHERE entity_id = $1", [id])).rows).toHaveLength(0);
  });

  it('revises posted account balances when a paid transfer is edited', async () => {
    const f = await fixture();
    const created = await client.query<{ id: string }>(
      `INSERT INTO account_transfers (household_id, kind, description, amount_cents, competence, effective_date, status, source_account_id, destination_account_id)
       VALUES ($1, 'asset_transfer', 'Original', 250, DATE '2026-02-01', DATE '2026-02-15', 'paid', $2, $3) RETURNING id`,
      [f.householdId, f.source, f.destination],
    );
    const transferId = created.rows[0]!.id;
    await client.query(
      `UPDATE account_transfers SET description = 'Corrected', amount_cents = 500,
         competence = DATE '2026-02-01', effective_date = DATE '2026-02-20', updated_at = clock_timestamp()
       WHERE id = $1`, [transferId],
    );
    const postings = await client.query<{ source_revision: number; source_leg: string; amount_cents: string; reversal_of: string | null }>(
      `SELECT source_revision, source_leg, amount_cents::text, reversal_of FROM account_postings
       WHERE source_type = 'account_transfer' AND source_id = $1 ORDER BY source_revision, source_leg`, [transferId],
    );
    expect(postings.rows.map(({ source_revision, source_leg, amount_cents, reversal_of }) => ({ source_revision, source_leg, amount_cents, reversed: reversal_of !== null }))).toEqual([
      { source_revision: 1, source_leg: 'destination', amount_cents: '250', reversed: false },
      { source_revision: 1, source_leg: 'source', amount_cents: '-250', reversed: false },
      { source_revision: 2, source_leg: 'destination', amount_cents: '-250', reversed: true },
      { source_revision: 2, source_leg: 'source', amount_cents: '250', reversed: true },
      { source_revision: 3, source_leg: 'destination', amount_cents: '500', reversed: false },
      { source_revision: 3, source_leg: 'source', amount_cents: '-500', reversed: false },
    ]);
  });

  it('rejects account class, snapshot boundary, and cross-household violations atomically', async () => {
    const f = await fixture();
    const other = await fixture();
    const insert = (source: string, destination: string, date: string, kind = 'asset_transfer') => client.query(
      `INSERT INTO account_transfers (household_id, kind, description, amount_cents, competence, effective_date, status, source_account_id, destination_account_id)
       VALUES ($1, $2, 'Transfer', 250, DATE '2026-02-01', $3::date, 'paid', $4, $5)`,
      [f.householdId, kind, date, source, destination],
    );
    await expect(insert(f.card, f.destination, '2026-02-15')).rejects.toMatchObject({ code: '23514' });
    await expect(insert(f.source, f.card, '2026-02-15')).rejects.toMatchObject({ code: '23514' });
    await expect(insert(f.source, f.card, '2999-01-01', 'card_payment')).rejects.toMatchObject({ code: '23514' });
    await expect(insert(f.source, other.destination, '2026-02-15')).rejects.toMatchObject({ code: '23503' });
    const rows = await client.query('SELECT id FROM account_postings WHERE household_id = $1', [f.householdId]);
    expect(rows.rows).toHaveLength(0);
  });

  it('credits an asset destination after both openings and leaves pending transfers unposted', async () => {
    const f = await fixture();
    const pending = await client.query<{ id: string }>(
      `INSERT INTO account_transfers (household_id, kind, description, amount_cents, competence, effective_date, status)
       VALUES ($1, 'asset_transfer', 'Pending transfer', 250, DATE '2026-02-01', DATE '2026-02-15', 'pending') RETURNING id`, [f.householdId],
    );
    expect((await client.query('SELECT id FROM account_postings WHERE source_id = $1', [pending.rows[0]!.id])).rows).toHaveLength(0);
    const paid = await client.query<{ id: string }>(
      `INSERT INTO account_transfers (household_id, kind, description, amount_cents, competence, effective_date, status, source_account_id, destination_account_id)
       VALUES ($1, 'asset_transfer', 'Transfer', 250, DATE '2026-02-01', DATE '2026-02-15', 'paid', $2, $3) RETURNING id`,
      [f.householdId, f.source, f.destination],
    );
    const postings = await client.query<{ account_id: string; amount_cents: string }>(
      'SELECT account_id, amount_cents::text FROM account_postings WHERE source_id = $1 ORDER BY source_leg', [paid.rows[0]!.id],
    );
    expect(postings.rows).toEqual([
      { account_id: f.destination, amount_cents: '250' }, { account_id: f.source, amount_cents: '-250' },
    ]);
  });
});
