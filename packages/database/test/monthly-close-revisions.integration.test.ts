import { randomUUID } from 'node:crypto';

import { Client } from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { runMigrations } from '../src/migrate.js';

const databaseUrl = process.env['DATABASE_URL'];
if (databaseUrl === undefined) throw new Error('DATABASE_URL is required for isolated integration tests');
const databaseName = `monthly_close_revisions_${randomUUID().replaceAll('-', '')}`;
const testUrl = new URL(databaseUrl);
testUrl.pathname = `/${databaseName}`;
const admin = new Client({ connectionString: databaseUrl });
const setup = new Client({ connectionString: testUrl.toString() });
const runtimeUrl = new URL(testUrl);
runtimeUrl.username = 'app_runtime';
runtimeUrl.password = 'local-only-app-password';
const runtime = new Client({ connectionString: runtimeUrl.toString() });

function quoteIdentifier(identifier: string): string {
  return `"${identifier.replaceAll('"', '""')}"`;
}

beforeAll(async () => {
  await admin.connect();
  await admin.query(`CREATE DATABASE ${quoteIdentifier(databaseName)}`);
  await runMigrations({ databaseUrl: testUrl.toString(),
    migrationsDirectory: new URL('../migrations/', import.meta.url).pathname });
  await setup.connect();
  await runtime.connect();
});

afterAll(async () => {
  await runtime.end();
  await setup.end();
  await admin.query(`DROP DATABASE IF EXISTS ${quoteIdentifier(databaseName)} WITH (FORCE)`);
  await admin.end();
});

describe('monthly close revisions schema', () => {
  it('stores a revision and reopen event as append-only household-scoped records', async () => {
    const householdId = randomUUID();
    const administratorId = randomUUID();
    await setup.query('INSERT INTO households (id, name) VALUES ($1, $2)',
      [householdId, 'Synthetic close revision household']);
    await setup.query("INSERT INTO household_members (household_id, user_id, role) VALUES ($1, $2, 'administrator')",
      [householdId, administratorId]);
    await setup.query("SELECT set_config('request.jwt.claim.sub', $1, false)", [administratorId]);

    const revision = await setup.query<{ id: string }>(
      `INSERT INTO monthly_close_revisions (household_id, competence, revision, snapshot, closed_by)
       VALUES ($1, DATE '2026-08-01', 1,
         '{"ordinary":{"totalIncomeCents":0,"totalExpenseCents":0,"resultCents":0},"accounts":[],"stocks":{"vaultBalanceCents":0,"investmentBalanceCents":null,"loanOutstandingPrincipalCents":0},"food":{"paidConsumptionCents":0}}'::jsonb,
         $2) RETURNING id`, [householdId, administratorId],
    );
    const revisionId = revision.rows[0]!.id;
    await expect(setup.query('UPDATE monthly_close_revisions SET snapshot = $2 WHERE household_id = $1 AND id = $3',
      [householdId, '{}', revisionId])).rejects.toMatchObject({ code: '23514' });
    await expect(setup.query('DELETE FROM monthly_close_revisions WHERE household_id = $1 AND id = $2',
      [householdId, revisionId])).rejects.toMatchObject({ code: '23514' });

    await setup.query(
      `INSERT INTO monthly_close_reopen_events (household_id, revision_id, reason, actor_user_id)
       VALUES ($1, $2, 'Synthetic audited reason', $3)`, [householdId, revisionId, administratorId],
    );
    await expect(setup.query('UPDATE monthly_close_reopen_events SET reason = $2 WHERE household_id = $1',
      [householdId, 'Rewritten reason'])).rejects.toMatchObject({ code: '23514' });
    await expect(setup.query('DELETE FROM monthly_close_reopen_events WHERE household_id = $1',
      [householdId])).rejects.toMatchObject({ code: '23514' });

    await expect(setup.query(
      `INSERT INTO monthly_close_revisions (household_id, competence, revision, snapshot, closed_by)
       VALUES ($1, DATE '2026-08-01', 1, '{}'::jsonb, $2)`, [householdId, administratorId],
    )).rejects.toMatchObject({ code: '23505' });
    const audit = await setup.query<{ entity_type: string; actor_user_id: string }>(
      `SELECT entity_type, actor_user_id FROM audit_events WHERE household_id = $1
       AND entity_type IN ('monthly_close_revisions', 'monthly_close_reopen_events') ORDER BY created_at`, [householdId],
    );
    expect(audit.rows).toEqual([
      { entity_type: 'monthly_close_revisions', actor_user_id: administratorId },
      { entity_type: 'monthly_close_reopen_events', actor_user_id: administratorId },
    ]);

    const memberId = randomUUID();
    const otherHouseholdId = randomUUID();
    const otherUserId = randomUUID();
    await setup.query('INSERT INTO households (id, name) VALUES ($1, $2)', [otherHouseholdId, 'Other synthetic household']);
    await setup.query("INSERT INTO household_members (household_id, user_id, role) VALUES ($1, $2, 'member'), ($3, $4, 'member')",
      [householdId, memberId, otherHouseholdId, otherUserId]);
    await runtime.query('BEGIN');
    try {
      await runtime.query('SET LOCAL ROLE app_authenticated');
      await runtime.query("SELECT set_config('request.jwt.claim.sub', $1, true)", [memberId]);
      const visible = await runtime.query<{ count: string }>(
        'SELECT count(*)::text AS count FROM monthly_close_revisions WHERE household_id = $1', [householdId]);
      expect(visible.rows[0]?.count).toBe('1');
      await expect(runtime.query(
        `INSERT INTO monthly_close_reopen_events (household_id, revision_id, reason, actor_user_id)
         VALUES ($1, $2, 'Member attempt', $3)`, [householdId, revisionId, memberId],
      )).rejects.toMatchObject({ code: '42501' });
      await runtime.query('ROLLBACK');
    } catch (error: unknown) {
      await runtime.query('ROLLBACK');
      throw error;
    }
    await runtime.query('BEGIN');
    try {
      await runtime.query('SET LOCAL ROLE app_authenticated');
      await runtime.query("SELECT set_config('request.jwt.claim.sub', $1, true)", [otherUserId]);
      const hidden = await runtime.query<{ count: string }>(
        'SELECT count(*)::text AS count FROM monthly_close_revisions WHERE household_id = $1', [householdId]);
      expect(hidden.rows[0]?.count).toBe('0');
      await runtime.query('COMMIT');
    } catch (error: unknown) {
      await runtime.query('ROLLBACK');
      throw error;
    }
  });
});
