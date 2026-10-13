import { randomUUID } from 'node:crypto';

import { Client } from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { runMigrations } from '../src/migrate.js';

const databaseUrl = process.env['DATABASE_URL'];

if (databaseUrl === undefined) {
  throw new Error('DATABASE_URL is required for schema integration tests');
}

const databaseName = `schema_test_${randomUUID().replaceAll('-', '')}`;
const testDatabaseUrl = new URL(databaseUrl);
testDatabaseUrl.pathname = `/${databaseName}`;
const adminClient = new Client({ connectionString: databaseUrl });
const client = new Client({ connectionString: testDatabaseUrl.toString() });

function quoteIdentifier(identifier: string): string {
  return `"${identifier.replaceAll('"', '""')}"`;
}

async function createHousehold(name: string): Promise<string> {
  const result = await client.query<{ readonly id: string }>(
    'INSERT INTO households (name) VALUES ($1) RETURNING id',
    [name],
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
});

afterAll(async () => {
  await client.end();
  await adminClient.query(
    `DROP DATABASE IF EXISTS ${quoteIdentifier(databaseName)} WITH (FORCE)`,
  );
  await adminClient.end();
});

describe('core financial schema', () => {
  it('serializes direct opening confirmation and account reclassification', async () => {
    const householdId = await createHousehold('Concurrent account opening household');
    const account = await client.query<{ readonly id: string }>(
      "INSERT INTO accounts (household_id, name, type, balance_class) VALUES ($1, 'Concurrent account', 'checking', 'asset') RETURNING id",
      [householdId],
    );
    const accountId = account.rows[0]!.id;
    const openingWriter = new Client({ connectionString: testDatabaseUrl.toString() });
    const classWriter = new Client({ connectionString: testDatabaseUrl.toString() });
    await openingWriter.connect();
    await classWriter.connect();
    try {
      await openingWriter.query('BEGIN');
      await openingWriter.query(
        "INSERT INTO account_opening_snapshots (household_id, account_id, balance_cents, as_of_date, actor_user_id) VALUES ($1, $2, 100, DATE '2026-09-28', $3)",
        [householdId, accountId, randomUUID()],
      );
      await classWriter.query('BEGIN');
      const backend = await classWriter.query<{ readonly pid: number }>('SELECT pg_backend_pid() AS pid');
      let classChangeFinished = false;
      const classChange = classWriter.query("UPDATE accounts SET balance_class = 'credit_card_liability' WHERE id = $1", [accountId])
        .then(() => 'changed', (error: { readonly code?: string }) => error.code ?? 'unknown_error')
        .finally(() => { classChangeFinished = true; });
      let waitingForAccountLock = false;
      for (let attempt = 0; attempt < 100 && !classChangeFinished; attempt += 1) {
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
      expect(await classChange).toBe('23514');
    } finally {
      await openingWriter.query('ROLLBACK');
      await classWriter.query('ROLLBACK');
      await openingWriter.end();
      await classWriter.end();
    }
  });

  it('keeps legacy account amounts unverified and protects a confirmed dated opening', async () => {
    const householdId = await createHousehold('Opening account household');
    const account = await client.query<{ readonly id: string; readonly balance_class: string | null }>(
      "INSERT INTO accounts (household_id, name, type, opening_balance_cents) VALUES ($1, 'Legacy account', 'checking', 1234) RETURNING id, balance_class",
      [householdId],
    );
    const accountId = account.rows[0]!.id;
    expect(account.rows[0]?.balance_class).toBeNull();
    const before = await client.query('SELECT id FROM account_opening_snapshots WHERE account_id = $1', [accountId]);
    expect(before.rows).toHaveLength(0);
    await client.query("UPDATE accounts SET balance_class = 'asset' WHERE id = $1", [accountId]);
    await expect(client.query(
      "INSERT INTO account_opening_snapshots (household_id, account_id, balance_cents, as_of_date, actor_user_id) VALUES ($1, $2, 1234, DATE '2026-09-28', $3)",
      [householdId, accountId, randomUUID()],
    )).resolves.toMatchObject({ rowCount: 1 });
    await expect(client.query(
      "UPDATE account_opening_snapshots SET balance_cents = 2000 WHERE account_id = $1",
      [accountId],
    )).rejects.toMatchObject({ code: '23514' });
    await expect(client.query(
      'DELETE FROM account_opening_snapshots WHERE account_id = $1',
      [accountId],
    )).rejects.toMatchObject({ code: '23514' });
    await expect(client.query(
      "UPDATE accounts SET balance_class = 'credit_card_liability' WHERE id = $1",
      [accountId],
    )).rejects.toMatchObject({ code: '23514' });
    await expect(client.query(
      "INSERT INTO accounts (household_id, name, type, balance_class) VALUES ($1, 'Invalid class', 'checking', 'unknown')",
      [householdId],
    )).rejects.toMatchObject({ code: '23514' });
    const futureAccount = await client.query<{ readonly id: string }>(
      "INSERT INTO accounts (household_id, name, type, balance_class) VALUES ($1, 'Future opening', 'checking', 'asset') RETURNING id",
      [householdId],
    );
    await expect(client.query(
      "INSERT INTO account_opening_snapshots (household_id, account_id, balance_cents, as_of_date, actor_user_id) VALUES ($1, $2, 0, ((clock_timestamp() AT TIME ZONE 'America/Sao_Paulo')::date + 1), $3)",
      [householdId, futureAccount.rows[0]!.id, randomUUID()],
    )).rejects.toMatchObject({ code: '23514' });
    const card = await client.query<{ readonly id: string }>(
      "INSERT INTO accounts (household_id, name, type, balance_class) VALUES ($1, 'Credit card', 'credit card', 'credit_card_liability') RETURNING id",
      [householdId],
    );
    await expect(client.query(
      "INSERT INTO account_opening_snapshots (household_id, account_id, balance_cents, as_of_date, actor_user_id) VALUES ($1, $2, -1, DATE '2026-09-28', $3)",
      [householdId, card.rows[0]!.id, randomUUID()],
    )).rejects.toMatchObject({ code: '23514' });
    await expect(client.query(
      "INSERT INTO account_opening_snapshots (household_id, account_id, balance_cents, as_of_date, actor_user_id) VALUES ($1, $2, 0, DATE '2026-09-28', $3)",
      [householdId, card.rows[0]!.id, randomUUID()],
    )).resolves.toMatchObject({ rowCount: 1 });
    const owedCard = await client.query<{ readonly id: string }>(
      "INSERT INTO accounts (household_id, name, type, balance_class) VALUES ($1, 'Card with amount owed', 'credit card', 'credit_card_liability') RETURNING id",
      [householdId],
    );
    await expect(client.query(
      "INSERT INTO account_opening_snapshots (household_id, account_id, balance_cents, as_of_date, actor_user_id) VALUES ($1, $2, 1500, DATE '2026-09-28', $3)",
      [householdId, owedCard.rows[0]!.id, randomUUID()],
    )).resolves.toMatchObject({ rowCount: 1 });
  });

  it('indexes household entity audit history for bounded recurrence pages', async () => {
    const result = await client.query<{ readonly indexdef: string }>(
      `SELECT indexdef FROM pg_indexes
       WHERE schemaname = 'public' AND tablename = 'audit_events'
         AND indexname = 'audit_events_entity_history_idx'`,
    );

    expect(result.rows).toHaveLength(1);
    expect(result.rows[0]?.indexdef).toContain('(household_id, entity_type, entity_id, created_at, id)');
  });

  it('indexes recurrence occurrence history by household, rule, date, and ID', async () => {
    const result = await client.query<{ readonly indexdef: string }>(
      `SELECT indexdef FROM pg_indexes
       WHERE schemaname = 'public' AND tablename = 'recurrence_occurrences'
         AND indexname = 'recurrence_occurrences_history_cursor_idx'`,
    );

    expect(result.rows).toHaveLength(1);
    expect(result.rows[0]?.indexdef).toContain('(household_id, rule_id, occurrence_date, id)');
  });

  it('stores a positive paid transaction with a month-aligned accounting period', async () => {
    const householdId = await createHousehold('Sample household');
    const account = await client.query<{ readonly id: string }>(
      "INSERT INTO accounts (household_id, name, type, balance_class) VALUES ($1, 'Salary account', 'checking', 'asset') RETURNING id",
      [householdId],
    );
    await client.query(
      "INSERT INTO account_opening_snapshots (household_id, account_id, balance_cents, as_of_date, actor_user_id) VALUES ($1, $2, 0, DATE '2025-12-31', $3)",
      [householdId, account.rows[0]!.id, randomUUID()],
    );

    await expect(
      client.query(
        `INSERT INTO transactions
          (household_id, type, description, amount_cents, accounting_period, status, settled_at, responsible_party, account_id)
         VALUES ($1, 'income', 'Sample salary', 125000, DATE '2026-01-01', 'paid', TIMESTAMPTZ '2026-01-10T12:00:00Z', 'he', $2)`,
        [householdId, account.rows[0]!.id],
      ),
    ).resolves.toMatchObject({ rowCount: 1 });
  });

  it('stores Pix payment metadata and restricts non-ordinary transfers to Pix', async () => {
    const householdId = await createHousehold('Pix transaction household');

    await expect(client.query(
      `INSERT INTO transactions
        (household_id, type, description, amount_cents, accounting_period, status, settled_at, responsible_party, payment_method)
       VALUES ($1, 'transfer', 'Sample Pix outflow', 1200, DATE '2026-01-01', 'paid', TIMESTAMPTZ '2026-01-10T12:00:00Z', 'shared', 'pix')`,
      [householdId],
    )).resolves.toMatchObject({ rowCount: 1 });

    await expect(client.query(
      `INSERT INTO transactions
        (household_id, type, description, amount_cents, accounting_period, status, responsible_party, payment_method)
       VALUES ($1, 'transfer', 'Invalid non-Pix transfer', 1200, DATE '2026-01-01', 'pending', 'shared', 'credit_card')`,
      [householdId],
    )).rejects.toMatchObject({ code: '23514' });

    await expect(client.query(
      `INSERT INTO transactions
        (household_id, type, description, amount_cents, accounting_period, status, responsible_party, payment_method)
       VALUES ($1, 'expense', 'Invalid payment method', 1200, DATE '2026-01-01', 'pending', 'shared', 'wire_transfer')`,
      [householdId],
    )).rejects.toMatchObject({ code: '23514' });
  });

  it('rejects zero cents, paid records without settlement, and non-month periods', async () => {
    const householdId = await createHousehold('Constraint household');
    const baseValues = `('${householdId}', 'expense', 'Sample expense', 100, DATE '2026-01-01', 'pending', 'shared')`;

    await expect(
      client.query(
        `INSERT INTO transactions (household_id, type, description, amount_cents, accounting_period, status, responsible_party)
         VALUES ${baseValues.replace(', 100,', ', 0,')}`,
      ),
    ).rejects.toMatchObject({ code: '23514' });

    await expect(
      client.query(
        `INSERT INTO transactions (household_id, type, description, amount_cents, accounting_period, status, responsible_party)
         VALUES ('${householdId}', 'expense', 'Unsettled paid expense', 100, DATE '2026-01-01', 'paid', 'shared')`,
      ),
    ).rejects.toMatchObject({ code: '23514' });

    await expect(
      client.query(
        `INSERT INTO transactions (household_id, type, description, amount_cents, accounting_period, status, responsible_party)
         VALUES ('${householdId}', 'expense', 'Misaligned period', 100, DATE '2026-01-15', 'pending', 'shared')`,
      ),
    ).rejects.toMatchObject({ code: '23514' });
  });

  it('allows cancelled records to retain a settlement date', async () => {
    const householdId = await createHousehold('Cancelled household');

    await expect(
      client.query(
        `INSERT INTO transactions
          (household_id, type, description, amount_cents, accounting_period, status, settled_at, responsible_party)
         VALUES ($1, 'expense', 'Cancelled sample expense', 100, DATE '2026-01-01', 'cancelled', TIMESTAMPTZ '2026-01-02T12:00:00Z', 'shared')`,
        [householdId],
      ),
    ).resolves.toMatchObject({ rowCount: 1 });
  });

  it('prevents a transaction from referencing an account in another household', async () => {
    const firstHouseholdId = await createHousehold('First household');
    const secondHouseholdId = await createHousehold('Second household');
    const account = await client.query<{ readonly id: string }>(
      'INSERT INTO accounts (household_id, name, type) VALUES ($1, $2, $3) RETURNING id',
      [firstHouseholdId, 'Sample account', 'checking'],
    );

    await expect(
      client.query(
        `INSERT INTO transactions
          (household_id, type, description, amount_cents, accounting_period, status, responsible_party, account_id)
         VALUES ($1, 'expense', 'Cross household reference', 100, DATE '2026-01-01', 'pending', 'shared', $2)`,
        [secondHouseholdId, account.rows[0]!.id],
      ),
    ).rejects.toMatchObject({ code: '23503' });
  });

  it('prevents cross-household categories and category parents', async () => {
    const firstHouseholdId = await createHousehold('Category household one');
    const secondHouseholdId = await createHousehold('Category household two');
    const parent = await client.query<{ readonly id: string }>(
      'INSERT INTO categories (household_id, name, type) VALUES ($1, $2, $3) RETURNING id',
      [firstHouseholdId, 'Sample parent category', 'income'],
    );

    await expect(
      client.query(
        'INSERT INTO categories (household_id, name, type, parent_category_id) VALUES ($1, $2, $3, $4)',
        [secondHouseholdId, 'Cross household child', 'income', parent.rows[0]!.id],
      ),
    ).rejects.toMatchObject({ code: '23503' });

    await expect(
      client.query(
        `INSERT INTO transactions
          (household_id, type, description, amount_cents, accounting_period, status, responsible_party, category_id)
         VALUES ($1, 'income', 'Cross household category', 100, DATE '2026-01-01', 'pending', 'shared', $2)`,
        [secondHouseholdId, parent.rows[0]!.id],
      ),
    ).rejects.toMatchObject({ code: '23503' });
  });

  it('soft deletes editable financial records without removing their history rows', async () => {
    const householdId = await createHousehold('Soft deletion household');
    const account = await client.query<{ readonly id: string }>(
      'INSERT INTO accounts (household_id, name, type) VALUES ($1, $2, $3) RETURNING id',
      [householdId, 'Sample account', 'checking'],
    );
    const category = await client.query<{ readonly id: string }>(
      'INSERT INTO categories (household_id, name, type) VALUES ($1, $2, $3) RETURNING id',
      [householdId, 'Sample category', 'expense'],
    );
    const transaction = await client.query<{ readonly id: string }>(
      `INSERT INTO transactions
        (household_id, type, description, amount_cents, accounting_period, status, responsible_party, account_id, category_id)
       VALUES ($1, 'expense', 'Sample record', 100, DATE '2026-01-01', 'pending', 'shared', $2, $3)
       RETURNING id`,
      [householdId, account.rows[0]!.id, category.rows[0]!.id],
    );

    await client.query('UPDATE accounts SET deleted_at = clock_timestamp() WHERE id = $1', [
      account.rows[0]!.id,
    ]);
    await client.query('UPDATE categories SET deleted_at = clock_timestamp() WHERE id = $1', [
      category.rows[0]!.id,
    ]);
    await client.query(
      'UPDATE transactions SET deleted_at = clock_timestamp() WHERE id = $1',
      [transaction.rows[0]!.id],
    );

    const remaining = await client.query<{ readonly count: string }>(
      `SELECT count(*)::text AS count
       FROM accounts a
       JOIN categories c USING (household_id)
       JOIN transactions t USING (household_id)
       WHERE a.deleted_at IS NOT NULL AND c.deleted_at IS NOT NULL AND t.deleted_at IS NOT NULL`,
    );
    expect(Number(remaining.rows[0]?.count)).toBe(1);
  });

  it('enforces unique scoped idempotency keys and valid SHA-256 hashes', async () => {
    const householdId = await createHousehold('Idempotency household');
    const actorId = randomUUID();
    const key = randomUUID();
    const values = [householdId, actorId, 'create_transaction', key, 'a'.repeat(64)];

    await client.query(
      `INSERT INTO idempotency_keys (household_id, actor_id, operation, key, payload_hash, response_status, response_body)
       VALUES ($1, $2, $3, $4, $5, 201, '{}'::jsonb)`,
      values,
    );

    await expect(
      client.query(
        `INSERT INTO idempotency_keys (household_id, actor_id, operation, key, payload_hash, response_status, response_body)
         VALUES ($1, $2, $3, $4, $5, 201, '{}'::jsonb)`,
        values,
      ),
    ).rejects.toMatchObject({ code: '23505' });

    await expect(
      client.query(
        `INSERT INTO idempotency_keys (household_id, actor_id, operation, key, payload_hash, response_status, response_body)
         VALUES ($1, $2, $3, $4, 'not-a-hash', 201, '{}'::jsonb)`,
        [householdId, actorId, 'create_transaction', randomUUID()],
      ),
    ).rejects.toMatchObject({ code: '23514' });
  });
});
