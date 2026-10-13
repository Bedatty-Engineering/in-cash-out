import { randomUUID } from 'node:crypto';

import { Client } from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { runMigrations } from '../src/migrate.js';

const databaseUrl = process.env['DATABASE_URL'];
if (databaseUrl === undefined) throw new Error('DATABASE_URL is required for Vault integration tests');
const databaseName = `vault_test_${randomUUID().replaceAll('-', '')}`;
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

describe('Vault movement persistence', () => {
  it('isolates households, requires accounts for completed movements, and preserves audited reversals', async () => {
    const firstHousehold = randomUUID();
    const secondHousehold = randomUUID();
    const firstUser = randomUUID();
    const secondUser = randomUUID();
    const firstAccount = randomUUID();
    const secondAccount = randomUUID();
    await client.query(`INSERT INTO households (id, name) VALUES ($1, 'First Vault household'), ($2, 'Second Vault household')`, [firstHousehold, secondHousehold]);
    await client.query(`INSERT INTO household_members (household_id, user_id, role) VALUES ($1, $2, 'member'), ($3, $4, 'administrator')`, [firstHousehold, firstUser, secondHousehold, secondUser]);
    await client.query(`INSERT INTO accounts (id, household_id, name, type, balance_class) VALUES ($1, $2, 'First account', 'checking', 'asset'), ($3, $4, 'Second account', 'checking', 'asset')`, [firstAccount, firstHousehold, secondAccount, secondHousehold]);
    await client.query(`INSERT INTO account_opening_snapshots (household_id, account_id, balance_cents, as_of_date, actor_user_id) VALUES ($1, $2, 0, DATE '2026-08-31', $3), ($4, $5, 0, DATE '2026-08-31', $6)`, [firstHousehold, firstAccount, firstUser, secondHousehold, secondAccount, secondUser]);
    const movement = randomUUID();

    await expect(client.query(
      `INSERT INTO vault_movements (household_id, description, direction, amount_cents, movement_date, status)
       VALUES ($1, 'Completed contribution', 'contribution', 5000, DATE '2026-10-01', 'completed')`,
      [firstHousehold],
    )).rejects.toMatchObject({ code: '23514' });
    await expect(client.query(
      `INSERT INTO vault_movements (id, household_id, description, direction, amount_cents, movement_date, status, account_id, completed_at)
       VALUES ($1, $2, 'Cross-household contribution', 'contribution', 5000, DATE '2026-10-01', 'completed', $3, clock_timestamp())`,
      [movement, firstHousehold, secondAccount],
    )).rejects.toMatchObject({ code: '23503' });

    await client.query(
      `INSERT INTO vault_movements (id, household_id, description, direction, amount_cents, movement_date, status, account_id, completed_at)
       VALUES ($1, $2, 'Completed contribution', 'contribution', 5000, DATE '2026-10-01', 'completed', $3, clock_timestamp())`,
      [movement, firstHousehold, firstAccount],
    );
    const planned = await client.query<{ readonly id: string }>(
      `INSERT INTO vault_movements (household_id, description, direction, amount_cents, movement_date, status)
       VALUES ($1, 'Planned withdrawal', 'withdrawal', 700, DATE '2026-11-01', 'planned') RETURNING id`,
      [firstHousehold],
    );
    await asUser(firstUser, async () => {
      const visible = await runtimeClient.query<{ readonly id: string }>('SELECT id FROM vault_movements');
      expect(visible.rows.map((row) => row.id).sort()).toEqual([movement, planned.rows[0]?.id].sort());
      const updated = await runtimeClient.query(
        `UPDATE vault_movements SET status = 'reversed', reversed_at = clock_timestamp(), reversal_reason = 'Duplicate entry', updated_at = clock_timestamp()
         WHERE id = $1 AND household_id = $2 RETURNING status`,
        [movement, firstHousehold],
      );
      expect(updated.rows).toEqual([{ status: 'reversed' }]);
    });

    await expect(asUser(firstUser, async () => runtimeClient.query('DELETE FROM vault_movements WHERE id = $1', [movement])))
      .rejects.toMatchObject({ code: '42501' });

    const audits = await client.query<{ readonly action: string; readonly previous_state: { status: string } | null; readonly subsequent_state: { status: string } | null }>(
      `SELECT action, previous_state, subsequent_state FROM audit_events
       WHERE household_id = $1 AND entity_type = 'vault_movements' AND entity_id = $2 ORDER BY created_at`,
      [firstHousehold, movement],
    );
    expect(audits.rows).toHaveLength(2);
    expect(audits.rows[1]).toMatchObject({ action: 'UPDATE', previous_state: { status: 'completed' }, subsequent_state: { status: 'reversed' } });
  });
});
