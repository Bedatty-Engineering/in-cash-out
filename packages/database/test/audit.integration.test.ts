import { randomUUID } from 'node:crypto';

import { Client } from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { runMigrations } from '../src/migrate.js';

const databaseUrl = process.env['DATABASE_URL'];

if (databaseUrl === undefined) {
  throw new Error('DATABASE_URL is required for audit integration tests');
}

const databaseName = `audit_test_${randomUUID().replaceAll('-', '')}`;
const testDatabaseUrl = new URL(databaseUrl);
testDatabaseUrl.pathname = `/${databaseName}`;
const adminClient = new Client({ connectionString: databaseUrl });
const client = new Client({ connectionString: testDatabaseUrl.toString() });
const applicationDatabaseUrl = new URL(testDatabaseUrl);
applicationDatabaseUrl.username = 'app_runtime';
applicationDatabaseUrl.password = 'local-only-app-password';
const runtimeClient = new Client({ connectionString: applicationDatabaseUrl.toString() });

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

describe('audit events', () => {
  it('records actor and before/after state and blocks direct audit writes', async () => {
    const householdId = randomUUID();
    const actorId = randomUUID();
    const accountId = randomUUID();
    await client.query('INSERT INTO households (id, name) VALUES ($1, $2)', [
      householdId,
      'Audit test household',
    ]);
    await client.query(
      "INSERT INTO household_members (household_id, user_id, role) VALUES ($1, $2, 'administrator')",
      [householdId, actorId],
    );

    await runtimeClient.query('BEGIN');
    await runtimeClient.query('SET LOCAL ROLE app_authenticated');
    await runtimeClient.query("SELECT set_config('request.jwt.claim.sub', $1, true)", [actorId]);
    await runtimeClient.query(
      'INSERT INTO accounts (id, household_id, name, type) VALUES ($1, $2, $3, $4)',
      [accountId, householdId, 'Original account', 'checking'],
    );
    await runtimeClient.query("UPDATE accounts SET name = 'Updated account' WHERE id = $1", [
      accountId,
    ]);
    await runtimeClient.query('UPDATE accounts SET deleted_at = clock_timestamp() WHERE id = $1', [
      accountId,
    ]);
    await runtimeClient.query('COMMIT');

    await runtimeClient.query('BEGIN');
    await runtimeClient.query('SET LOCAL ROLE app_authenticated');
    await runtimeClient.query("SELECT set_config('request.jwt.claim.sub', $1, true)", [actorId]);
    await expect(
      runtimeClient.query(
        `INSERT INTO audit_events (household_id, action, entity_type, entity_id)
         VALUES ($1, 'forged', 'account', $2)`,
        [householdId, accountId],
      ),
    ).rejects.toMatchObject({ code: '42501' });
    await runtimeClient.query('ROLLBACK');

    const events = await client.query<{
      readonly action: string;
      readonly actor_user_id: string | null;
      readonly previous_state: { name?: string } | null;
      readonly subsequent_state: { name?: string } | null;
    }>(
      'SELECT action, actor_user_id, previous_state, subsequent_state FROM audit_events WHERE entity_id = $1 ORDER BY created_at, id',
      [accountId],
    );

    expect(events.rows).toHaveLength(3);
    expect(events.rows.map((event) => event.action)).toEqual([
      'INSERT',
      'UPDATE',
      'UPDATE',
    ]);
    expect(events.rows.every((event) => event.actor_user_id === actorId)).toBe(true);
    expect(events.rows[0]?.subsequent_state?.name).toBe('Original account');
    expect(events.rows[1]?.previous_state?.name).toBe('Original account');
    expect(events.rows[1]?.subsequent_state?.name).toBe('Updated account');
    expect(events.rows[2]?.previous_state?.name).toBe('Updated account');
  });

  it('does not grant authenticated users direct execution of the trigger function', async () => {
    const result = await client.query<{ readonly can_execute: boolean }>(
      `SELECT has_function_privilege(
        'app_authenticated',
        'public.audit_row_changes()',
        'EXECUTE'
      ) AS can_execute`,
    );

    expect(result.rows[0]?.can_execute).toBe(false);
  });
});
