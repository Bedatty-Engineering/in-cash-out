import { randomUUID } from 'node:crypto';

import { Client } from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { runMigrations } from '../src/migrate.js';
import { runSeed } from '../src/seed.js';

const databaseUrl = process.env['DATABASE_URL'];
if (databaseUrl === undefined) throw new Error('DATABASE_URL is required for account posting integration tests');

const databaseName = `account_postings_test_${randomUUID().replaceAll('-', '')}`;
const testDatabaseUrl = new URL(databaseUrl);
testDatabaseUrl.pathname = `/${databaseName}`;
const adminClient = new Client({ connectionString: databaseUrl });
const client = new Client({ connectionString: testDatabaseUrl.toString() });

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

async function createAccount(balanceClass: 'asset' | 'credit_card_liability') {
  const householdId = randomUUID();
  const accountId = randomUUID();
  const actorId = randomUUID();
  await client.query('INSERT INTO households (id, name) VALUES ($1, $2)', [householdId, 'Account posting household']);
  await client.query(
    'INSERT INTO accounts (id, household_id, name, type, balance_class) VALUES ($1, $2, $3, $4, $5)',
    [accountId, householdId, 'Verified account', balanceClass === 'asset' ? 'checking' : 'credit card', balanceClass],
  );
  await client.query(
    "INSERT INTO account_opening_snapshots (household_id, account_id, balance_cents, as_of_date, actor_user_id) VALUES ($1, $2, 1000, DATE '2026-01-31', $3)",
    [householdId, accountId, actorId],
  );
  return { householdId, accountId };
}

async function createTransaction(input: {
  householdId: string;
  accountId?: string | null;
  type: 'income' | 'expense' | 'transfer';
  status: 'paid' | 'pending';
  paymentMethod?: string | null;
  settledAt?: string | null;
  amountCents?: number;
}) {
  return client.query<{ readonly id: string }>(
    `INSERT INTO transactions
       (household_id, type, description, amount_cents, accounting_period, status, settled_at, responsible_party, account_id, payment_method)
     VALUES ($1, $2, 'Account posting test', $3, DATE '2026-01-01', $4, $5::timestamptz, 'shared', $6, $7)
     RETURNING id`,
    [input.householdId, input.type, input.amountCents ?? 250, input.status, input.settledAt ?? null, input.accountId ?? null, input.paymentMethod ?? null],
  );
}

beforeAll(async () => {
  await adminClient.connect();
  await adminClient.query(`CREATE DATABASE ${quoteIdentifier(databaseName)}`);
  await runMigrations({ databaseUrl: testDatabaseUrl.toString(), migrationsDirectory: new URL('../migrations/', import.meta.url).pathname });
  await client.connect();
});

afterAll(async () => {
  await client.end();
  await adminClient.query(`DROP DATABASE IF EXISTS ${quoteIdentifier(databaseName)} WITH (FORCE)`);
  await adminClient.end();
});

describe('ordinary account postings', () => {
  it('rejects future paid settlement dates at the database boundary', async () => {
    const asset = await createAccount('asset');
    await expect(createTransaction({
      ...asset, type: 'income', status: 'paid', settledAt: `${nextDate(brazilToday())}T12:00:00.000Z`,
    })).rejects.toMatchObject({ code: '23514' });
    const transactions = await client.query('SELECT id FROM transactions WHERE household_id = $1', [asset.householdId]);
    expect(transactions.rows).toHaveLength(0);
  });

  it('posts paid income to an asset on its Brazil-local settlement date', async () => {
    const { householdId, accountId } = await createAccount('asset');
    const created = await createTransaction({
      householdId, accountId, type: 'income', status: 'paid',
      settledAt: '2026-02-02T02:30:00.000Z', amountCents: 250,
    });
    const postings = await client.query<{ readonly amount_cents: string; readonly effective_date: string; readonly account_id: string }>(
      "SELECT amount_cents::text, to_char(effective_date, 'YYYY-MM-DD') AS effective_date, account_id FROM account_postings WHERE source_type = 'transaction' AND source_id = $1",
      [created.rows[0]!.id],
    );
    expect(postings.rows).toEqual([{ amount_cents: '250', effective_date: '2026-02-01', account_id: accountId }]);
  });

  it('debits paid asset expenses and increases a credit card liability once', async () => {
    const asset = await createAccount('asset');
    const card = await createAccount('credit_card_liability');
    const assetTransaction = await createTransaction({
      ...asset, type: 'expense', status: 'paid', paymentMethod: 'pix',
      settledAt: '2026-02-15T12:00:00.000Z',
    });
    const cardTransaction = await createTransaction({
      ...card, type: 'expense', status: 'paid', paymentMethod: 'credit_card',
      settledAt: '2026-02-15T12:00:00.000Z',
    });
    const result = await client.query<{ readonly source_id: string; readonly amount_cents: string }>(
      'SELECT source_id, amount_cents::text FROM account_postings WHERE source_id = ANY($1::uuid[]) ORDER BY amount_cents',
      [[assetTransaction.rows[0]!.id, cardTransaction.rows[0]!.id]],
    );
    expect(result.rows).toEqual([
      { source_id: assetTransaction.rows[0]!.id, amount_cents: '-250' },
      { source_id: cardTransaction.rows[0]!.id, amount_cents: '250' },
    ]);
  });

  it('keeps planned, pending, and legacy Pix records outside account postings', async () => {
    const asset = await createAccount('asset');
    await createTransaction({ ...asset, type: 'income', status: 'pending' });
    await createTransaction({ ...asset, type: 'expense', status: 'pending', paymentMethod: 'pix' });
    await createTransaction({
      householdId: asset.householdId, type: 'transfer', status: 'paid', paymentMethod: 'pix',
      settledAt: '2026-02-15T12:00:00.000Z',
    });
    const postings = await client.query('SELECT id FROM account_postings WHERE household_id = $1', [asset.householdId]);
    expect(postings.rows).toHaveLength(0);
  });

  it('rejects missing, unverified, incompatible, and pre-opening accounts atomically', async () => {
    const asset = await createAccount('asset');
    const card = await createAccount('credit_card_liability');
    const base = { householdId: asset.householdId, type: 'expense' as const, status: 'paid' as const };
    await expect(createTransaction({ ...base, paymentMethod: 'pix', settledAt: '2026-02-15T12:00:00.000Z' }))
      .rejects.toMatchObject({ code: '23514' });
    await expect(createTransaction({ ...base, accountId: asset.accountId, paymentMethod: 'credit_card', settledAt: '2026-02-15T12:00:00.000Z' }))
      .rejects.toMatchObject({ code: '23514' });
    await expect(createTransaction({ ...base, accountId: asset.accountId, paymentMethod: 'pix', settledAt: '2026-01-31T12:00:00.000Z' }))
      .rejects.toMatchObject({ code: '23514' });
    await expect(createTransaction({ ...base, accountId: asset.accountId, paymentMethod: 'pix', settledAt: '2026-01-30T12:00:00.000Z' }))
      .rejects.toMatchObject({ code: '23514' });
    await expect(createTransaction({ ...base, accountId: card.accountId, paymentMethod: 'pix', settledAt: '2026-02-15T12:00:00.000Z' }))
      .rejects.toMatchObject({ code: '23503' });
    const sameHouseholdCard = await client.query<{ readonly id: string }>(
      "INSERT INTO accounts (household_id, name, type, balance_class) VALUES ($1, 'Same-household card', 'credit card', 'credit_card_liability') RETURNING id",
      [asset.householdId],
    );
    await client.query(
      "INSERT INTO account_opening_snapshots (household_id, account_id, balance_cents, as_of_date, actor_user_id) VALUES ($1, $2, 0, DATE '2026-01-31', $3)",
      [asset.householdId, sameHouseholdCard.rows[0]!.id, randomUUID()],
    );
    await expect(createTransaction({ ...base, accountId: sameHouseholdCard.rows[0]!.id, paymentMethod: 'pix', settledAt: '2026-02-15T12:00:00.000Z' }))
      .rejects.toMatchObject({ code: '23514' });
    const unverified = await client.query<{ readonly id: string }>(
      "INSERT INTO accounts (household_id, name, type, balance_class) VALUES ($1, 'Unverified', 'checking', 'asset') RETURNING id",
      [asset.householdId],
    );
    await expect(createTransaction({ ...base, accountId: unverified.rows[0]!.id, paymentMethod: 'pix', settledAt: '2026-02-15T12:00:00.000Z' }))
      .rejects.toMatchObject({ code: '23514' });
    const remaining = await client.query('SELECT id FROM transactions WHERE household_id = $1', [asset.householdId]);
    expect(remaining.rows).toHaveLength(0);
  });

  it('appends exact compensating postings for a paid correction and cancellation', async () => {
    const asset = await createAccount('asset');
    const created = await createTransaction({
      ...asset, type: 'income', status: 'paid', settledAt: '2026-02-15T12:00:00.000Z', amountCents: 100,
    });
    const id = created.rows[0]!.id;
    await client.query('UPDATE transactions SET amount_cents = 100 WHERE id = $1', [id]);
    await client.query('UPDATE transactions SET amount_cents = 150 WHERE id = $1', [id]);
    await client.query("UPDATE transactions SET status = 'cancelled' WHERE id = $1", [id]);
    await client.query("UPDATE transactions SET status = 'cancelled' WHERE id = $1", [id]);
    const postings = await client.query<{ readonly amount_cents: string; readonly reversal_of: string | null; readonly id: string }>(
      'SELECT id, amount_cents::text, reversal_of FROM account_postings WHERE source_id = $1 ORDER BY source_revision', [id],
    );
    expect(postings.rows.map((row) => row.amount_cents)).toEqual(['100', '-100', '150', '-150']);
    expect(postings.rows[1]?.reversal_of).toBe(postings.rows[0]?.id);
    expect(postings.rows[3]?.reversal_of).toBe(postings.rows[2]?.id);
    const total = postings.rows.reduce((sum, row) => sum + Number(row.amount_cents), 0);
    expect(total).toBe(0);
  });

  it('rejects direct posting edits and inserts by application role', async () => {
    const asset = await createAccount('asset');
    const userId = randomUUID();
    await client.query(
      "INSERT INTO household_members (household_id, user_id, role) VALUES ($1, $2, 'member')",
      [asset.householdId, userId],
    );
    const created = await createTransaction({ ...asset, type: 'income', status: 'paid', settledAt: '2026-02-15T12:00:00.000Z' });
    const posting = await client.query<{ readonly id: string }>('SELECT id FROM account_postings WHERE source_id = $1', [created.rows[0]!.id]);
    await expect(client.query('UPDATE account_postings SET amount_cents = 1 WHERE id = $1', [posting.rows[0]!.id]))
      .rejects.toMatchObject({ code: '23514' });
    await expect(client.query('DELETE FROM account_postings WHERE id = $1', [posting.rows[0]!.id]))
      .rejects.toMatchObject({ code: '23514' });
    const runtimeUrl = new URL(testDatabaseUrl);
    runtimeUrl.username = 'app_runtime';
    runtimeUrl.password = 'local-only-app-password';
    const runtimeClient = new Client({ connectionString: runtimeUrl.toString() });
    await runtimeClient.connect();
    try {
      await runtimeClient.query('BEGIN');
      await runtimeClient.query('SET LOCAL ROLE app_authenticated');
      await runtimeClient.query("SELECT set_config('request.jwt.claim.sub', $1, true)", [userId]);
      const visible = await runtimeClient.query<{ readonly id: string }>('SELECT id FROM account_postings');
      expect(visible.rows).toEqual([{ id: posting.rows[0]!.id }]);
      await runtimeClient.query('UPDATE transactions SET amount_cents = 300 WHERE id = $1', [created.rows[0]!.id]);
      const correction = await runtimeClient.query<{ readonly amount_cents: string; readonly actor_user_id: string | null }>(
        'SELECT amount_cents::text, actor_user_id FROM account_postings WHERE source_id = $1 ORDER BY source_revision',
        [created.rows[0]!.id],
      );
      expect(correction.rows).toEqual([
        { amount_cents: '250', actor_user_id: null },
        { amount_cents: '-250', actor_user_id: userId },
        { amount_cents: '300', actor_user_id: userId },
      ]);
      await expect(runtimeClient.query(
        "INSERT INTO account_postings (household_id, account_id, source_type, source_id, source_revision, competence, effective_date, amount_cents) VALUES ($1, $2, 'transaction', $3, 9, DATE '2026-02-01', DATE '2026-02-15', 1)",
        [asset.householdId, asset.accountId, randomUUID()],
      )).rejects.toMatchObject({ code: '42501' });
    } finally {
      await runtimeClient.query('ROLLBACK');
      await runtimeClient.end();
    }
  });

  it('rejects direct transaction identity changes that could bypass a posting reversal', async () => {
    const asset = await createAccount('asset');
    const created = await createTransaction({
      ...asset, type: 'income', status: 'paid', settledAt: '2026-02-15T12:00:00.000Z',
    });
    await expect(client.query('UPDATE transactions SET id = $1 WHERE id = $2', [randomUUID(), created.rows[0]!.id]))
      .rejects.toMatchObject({ code: '23514' });
    const other = await createAccount('asset');
    await expect(client.query('UPDATE transactions SET household_id = $1, account_id = $2 WHERE id = $3', [
      other.householdId, other.accountId, created.rows[0]!.id,
    ]))
      .rejects.toMatchObject({ code: '23514' });
    const postings = await client.query('SELECT id FROM account_postings WHERE source_id = $1', [created.rows[0]!.id]);
    expect(postings.rows).toHaveLength(1);
  });

  it('reconstructs only post-opening paid legacy rows when an existing account is verified', async () => {
    const householdId = randomUUID();
    const accountId = randomUUID();
    await client.query('INSERT INTO households (id, name) VALUES ($1, $2)', [householdId, 'Legacy account household']);
    await client.query(
      "INSERT INTO accounts (id, household_id, name, type, balance_class) VALUES ($1, $2, 'Legacy asset', 'checking', 'asset')",
      [accountId, householdId],
    );
    await client.query('BEGIN');
    try {
      await client.query('SET LOCAL session_replication_role = replica');
      await createTransaction({ householdId, accountId, type: 'income', status: 'paid', settledAt: '2026-01-31T12:00:00.000Z' });
      await createTransaction({ householdId, accountId, type: 'income', status: 'paid', settledAt: '2026-02-01T12:00:00.000Z' });
      await client.query('COMMIT');
    } catch (error: unknown) {
      await client.query('ROLLBACK');
      throw error;
    }
    await client.query(
      "INSERT INTO account_opening_snapshots (household_id, account_id, balance_cents, as_of_date, actor_user_id) VALUES ($1, $2, 250, DATE '2026-01-31', $3)",
      [householdId, accountId, randomUUID()],
    );
    await client.query('SELECT backfill_ordinary_account_postings($1, $2)', [householdId, accountId]);
    const postings = await client.query<{ readonly amount_cents: string; readonly effective_date: string }>(
      "SELECT amount_cents::text, to_char(effective_date, 'YYYY-MM-DD') AS effective_date FROM account_postings WHERE household_id = $1 ORDER BY effective_date",
      [householdId],
    );
    expect(postings.rows).toEqual([{ amount_cents: '250', effective_date: '2026-02-01' }]);
  });

  it('allows an administrator to audit a legacy account-method correction before opening confirmation', async () => {
    const householdId = randomUUID();
    const accountId = randomUUID();
    const administratorId = randomUUID();
    const memberId = randomUUID();
    await client.query('INSERT INTO households (id, name) VALUES ($1, $2)', [householdId, 'Legacy correction household']);
    await client.query(
      "INSERT INTO household_members (household_id, user_id, role) VALUES ($1, $2, 'administrator'), ($1, $3, 'member')",
      [householdId, administratorId, memberId],
    );
    await client.query(
      "INSERT INTO accounts (id, household_id, name, type, balance_class) VALUES ($1, $2, 'Legacy asset', 'checking', 'asset')",
      [accountId, householdId],
    );
    await client.query('BEGIN');
    let transactionId: string;
    try {
      await client.query('SET LOCAL session_replication_role = replica');
      const legacy = await createTransaction({
        householdId, accountId, type: 'expense', status: 'paid', paymentMethod: 'credit_card',
        settledAt: `${brazilToday()}T12:00:00.000Z`, amountCents: 250,
      });
      transactionId = legacy.rows[0]!.id;
      await client.query('COMMIT');
    } catch (error: unknown) {
      await client.query('ROLLBACK');
      throw error;
    }

    await expect(client.query("INSERT INTO account_opening_snapshots (household_id, account_id, balance_cents, as_of_date, actor_user_id) VALUES ($1, $2, 1000, $3::date, $4)",
      [householdId, accountId, previousDate(brazilToday()), administratorId])).rejects.toMatchObject({ code: '23514' });

    const runtimeUrl = new URL(testDatabaseUrl);
    runtimeUrl.username = 'app_runtime';
    runtimeUrl.password = 'local-only-app-password';
    const runtimeClient = new Client({ connectionString: runtimeUrl.toString() });
    await runtimeClient.connect();
    try {
      await runtimeClient.query('BEGIN');
      await runtimeClient.query('SET LOCAL ROLE app_authenticated');
      await runtimeClient.query("SELECT set_config('request.jwt.claim.sub', $1, true)", [memberId]);
      await expect(runtimeClient.query("UPDATE transactions SET payment_method = 'pix' WHERE household_id = $1 AND id = $2", [householdId, transactionId]))
        .rejects.toMatchObject({ code: '42501' });
      await runtimeClient.query('ROLLBACK');

      await runtimeClient.query('BEGIN');
      await runtimeClient.query('SET LOCAL ROLE app_authenticated');
      await runtimeClient.query("SELECT set_config('request.jwt.claim.sub', $1, true)", [administratorId]);
      await expect(runtimeClient.query(
        "UPDATE transactions SET payment_method = 'pix', amount_cents = 300 WHERE household_id = $1 AND id = $2",
        [householdId, transactionId],
      )).rejects.toMatchObject({ code: '23514' });
      await runtimeClient.query('ROLLBACK');

      await runtimeClient.query('BEGIN');
      await runtimeClient.query('SET LOCAL ROLE app_authenticated');
      await runtimeClient.query("SELECT set_config('request.jwt.claim.sub', $1, true)", [administratorId]);
      await runtimeClient.query("UPDATE transactions SET payment_method = 'pix' WHERE household_id = $1 AND id = $2", [householdId, transactionId]);
      await runtimeClient.query('COMMIT');
    } finally {
      await runtimeClient.end();
    }

    await client.query(
      'INSERT INTO account_opening_snapshots (household_id, account_id, balance_cents, as_of_date, actor_user_id) VALUES ($1, $2, 1000, $3::date, $4)',
      [householdId, accountId, previousDate(brazilToday()), administratorId],
    );
    const posting = await client.query<{ readonly amount_cents: string }>(
      "SELECT amount_cents::text FROM account_postings WHERE source_type = 'transaction' AND source_id = $1",
      [transactionId],
    );
    expect(posting.rows).toEqual([{ amount_cents: '-250' }]);
    const audit = await client.query<{ readonly actor_user_id: string; readonly previous_state: { readonly payment_method: string }; readonly subsequent_state: { readonly payment_method: string } }>(
      "SELECT actor_user_id, previous_state, subsequent_state FROM audit_events WHERE entity_type = 'transactions' AND entity_id = $1 AND action = 'UPDATE'",
      [transactionId],
    );
    expect(audit.rows).toMatchObject([{ actor_user_id: administratorId, previous_state: { payment_method: 'credit_card' }, subsequent_state: { payment_method: 'pix' } }]);
  });

  it('serializes a paid edit with opening backfill and reverses the reconstructed amount', async () => {
    const householdId = randomUUID();
    const accountId = randomUUID();
    await client.query('INSERT INTO households (id, name) VALUES ($1, $2)', [householdId, 'Concurrent posting household']);
    await client.query(
      "INSERT INTO accounts (id, household_id, name, type, balance_class) VALUES ($1, $2, 'Concurrent account', 'checking', 'asset')",
      [accountId, householdId],
    );
    await client.query('BEGIN');
    let transactionId: string;
    try {
      await client.query('SET LOCAL session_replication_role = replica');
      const created = await createTransaction({
        householdId, accountId, type: 'income', status: 'paid', settledAt: '2026-02-15T12:00:00.000Z',
      });
      transactionId = created.rows[0]!.id;
      await client.query('COMMIT');
    } catch (error: unknown) {
      await client.query('ROLLBACK');
      throw error;
    }

    const openingWriter = new Client({ connectionString: testDatabaseUrl.toString() });
    const editWriter = new Client({ connectionString: testDatabaseUrl.toString() });
    await openingWriter.connect();
    await editWriter.connect();
    try {
      await openingWriter.query('BEGIN');
      await openingWriter.query(
        "INSERT INTO account_opening_snapshots (household_id, account_id, balance_cents, as_of_date, actor_user_id) VALUES ($1, $2, 1000, DATE '2026-01-31', $3)",
        [householdId, accountId, randomUUID()],
      );
      await editWriter.query('BEGIN');
      const backend = await editWriter.query<{ readonly pid: number }>('SELECT pg_backend_pid() AS pid');
      let editFinished = false;
      const edit = editWriter.query('UPDATE transactions SET amount_cents = 300 WHERE id = $1', [transactionId!])
        .finally(() => { editFinished = true; });
      let waitingForAccountLock = false;
      for (let attempt = 0; attempt < 100 && !editFinished; attempt += 1) {
        const activity = await client.query<{ readonly wait_event_type: string | null }>(
          'SELECT wait_event_type FROM pg_stat_activity WHERE pid = $1',
          [backend.rows[0]!.pid],
        );
        if (activity.rows[0]?.wait_event_type === 'Lock') {
          waitingForAccountLock = true;
          break;
        }
        await new Promise((resolve) => setTimeout(resolve, 10));
      }
      expect(waitingForAccountLock).toBe(true);
      await openingWriter.query('COMMIT');
      await edit;
      await editWriter.query('COMMIT');
      const postings = await client.query<{ readonly id: string; readonly amount_cents: string; readonly reversal_of: string | null }>(
        'SELECT id, amount_cents::text, reversal_of FROM account_postings WHERE source_id = $1 ORDER BY source_revision',
        [transactionId!],
      );
      expect(postings.rows.map((row) => row.amount_cents)).toEqual(['250', '-250', '300']);
      expect(postings.rows[1]?.reversal_of).toBe(postings.rows[0]?.id);
    } finally {
      await openingWriter.query('ROLLBACK');
      await editWriter.query('ROLLBACK');
      await openingWriter.end();
      await editWriter.end();
    }
  });

  it('seeds verified synthetic accounts and posts the paid sample income once', async () => {
    const users = new Map<string, string>();
    const fetcher: typeof fetch = async (_input, init) => {
      if (init?.method !== 'POST') return Response.json({ users: [] });
      const body = JSON.parse(String(init.body)) as { readonly email: string };
      let userId = users.get(body.email);
      if (userId === undefined) {
        userId = randomUUID();
        users.set(body.email, userId);
      }
      return Response.json({ id: userId, email: body.email });
    };
    const runtimeUrl = new URL(testDatabaseUrl);
    runtimeUrl.username = 'app_runtime';
    runtimeUrl.password = 'local-only-app-password';
    const options = {
      applicationDatabaseUrl: runtimeUrl.toString(),
      authUrl: 'http://auth.invalid',
      databaseUrl: testDatabaseUrl.toString(),
      jwtSecret: 'synthetic-test-secret',
      password: 'synthetic-test-password',
      fetcher,
    };
    await runSeed(options);
    await runSeed(options);
    const openings = await client.query<{ readonly count: string }>(
      "SELECT count(*)::text AS count FROM account_opening_snapshots WHERE account_id IN ('30000000-0000-4000-8000-000000000001', '30000000-0000-4000-8000-000000000002')",
    );
    expect(openings.rows[0]?.count).toBe('2');
    const postings = await client.query<{ readonly amount_cents: string }>(
      "SELECT amount_cents::text FROM account_postings WHERE source_id = '10000000-0000-4000-8000-000000000001'",
    );
    expect(postings.rows).toEqual([{ amount_cents: '250000' }]);
  });
});
