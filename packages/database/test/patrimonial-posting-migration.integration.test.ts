import { randomUUID } from 'node:crypto';
import { copyFile, mkdtemp, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { Client } from 'pg';
import { expect, it } from 'vitest';

import { runMigrations } from '../src/migrate.js';

const databaseUrl = process.env['DATABASE_URL'];
if (databaseUrl === undefined) throw new Error('DATABASE_URL is required');
const name = `patrimonial_migration_test_${randomUUID().replaceAll('-', '')}`;
const url = new URL(databaseUrl);
url.pathname = `/${name}`;
const quote = (value: string) => `"${value.replaceAll('"', '""')}"`;

it('reconstructs only post-opening patrimonial effects and never replays legacy Pix', async () => {
  const admin = new Client({ connectionString: databaseUrl });
  const client = new Client({ connectionString: url.toString() });
  const sourceDirectory = new URL('../migrations/', import.meta.url).pathname;
  const oldDirectory = await mkdtemp(join(tmpdir(), 'patrimonial-old-migrations-'));
  await admin.connect();
  try {
    await admin.query(`CREATE DATABASE ${quote(name)}`);
    for (const file of await readdir(sourceDirectory)) {
      if (/^\d{4}_.*\.sql$/.test(file) && !file.startsWith('0024_')) {
        await copyFile(join(sourceDirectory, file), join(oldDirectory, file));
      }
    }
    await runMigrations({ databaseUrl: url.toString(), migrationsDirectory: oldDirectory });
    await client.connect();
    const household = randomUUID();
    const asset = randomUUID();
    await client.query('INSERT INTO households (id, name) VALUES ($1, $2)', [household, 'Synthetic migration household']);
    await client.query("INSERT INTO accounts (id, household_id, name, type, balance_class) VALUES ($1, $2, 'Synthetic asset', 'checking', 'asset')", [asset, household]);
    await client.query("INSERT INTO account_opening_snapshots (household_id, account_id, balance_cents, as_of_date, actor_user_id) VALUES ($1, $2, 0, DATE '2026-01-31', $3)", [household, asset, randomUUID()]);
    const before = (await client.query<{ id: string }>(`INSERT INTO vault_movements (household_id, description, direction, amount_cents, movement_date, status, account_id, completed_at) VALUES ($1, 'Before opening', 'contribution', 100, DATE '2026-01-31', 'completed', $2, clock_timestamp()) RETURNING id`, [household, asset])).rows[0]!.id;
    const actor = randomUUID();
    await client.query("SELECT set_config('request.jwt.claim.sub', $1, false)", [actor]);
    const after = (await client.query<{ id: string }>(`INSERT INTO vault_movements (household_id, description, direction, amount_cents, movement_date, status, account_id, completed_at) VALUES ($1, 'After opening', 'contribution', 200, DATE '2026-02-01', 'completed', $2, clock_timestamp()) RETURNING id`, [household, asset])).rows[0]!.id;
    await client.query("SELECT set_config('request.jwt.claim.sub', '', false)");
    const reversed = (await client.query<{ id: string }>(`INSERT INTO vault_movements (household_id, description, direction, amount_cents, movement_date, status, account_id, completed_at, reversed_at, reversal_reason) VALUES ($1, 'Reversed movement', 'withdrawal', 50, DATE '2026-02-02', 'reversed', $2, clock_timestamp(), clock_timestamp(), 'Correction') RETURNING id`, [household, asset])).rows[0]!.id;
    const loan = (await client.query<{ id: string }>(`INSERT INTO fund_pix_advances (household_id, description, counterparty_name, principal_cents, advance_date, due_date, source_account_id) VALUES ($1, 'Loan', 'Synthetic person', 300, DATE '2026-02-03', DATE '2026-03-03', $2) RETURNING id`, [household, asset])).rows[0]!.id;
    await client.query("INSERT INTO investment_openings (household_id, as_of_date, balance_cents) VALUES ($1, DATE '2026-01-31', 0)", [household]);
    const investment = (await client.query<{ id: string }>(`INSERT INTO investment_movements (household_id, kind, amount_cents, movement_date, reason, investment_name, source_account_id) VALUES ($1, 'contribution', 400, DATE '2026-02-04', 'Contribution', 'Synthetic product', $2) RETURNING id`, [household, asset])).rows[0]!.id;
    const laterAccount = randomUUID();
    await client.query("INSERT INTO accounts (id, household_id, name, type, balance_class) VALUES ($1, $2, 'Later opening asset', 'checking', 'asset')", [laterAccount, household]);
    const laterMovement = (await client.query<{ id: string }>(`INSERT INTO vault_movements (household_id, description, direction, amount_cents, movement_date, status, account_id, completed_at) VALUES ($1, 'Later confirmed account', 'contribution', 125, DATE '2026-02-05', 'completed', $2, clock_timestamp()) RETURNING id`, [household, laterAccount])).rows[0]!.id;
    await client.query("INSERT INTO transactions (household_id, type, description, amount_cents, accounting_period, status, settled_at, responsible_party, payment_method) VALUES ($1, 'transfer', 'Legacy Pix outflow', 900, DATE '2026-02-01', 'paid', TIMESTAMPTZ '2026-02-01 12:00:00+00', 'shared', 'pix')", [household]);
    await runMigrations({ databaseUrl: url.toString(), migrationsDirectory: sourceDirectory });
    await client.query('SELECT public.backfill_patrimonial_account_postings($1, $2)', [household, asset]);
    const rows = (await client.query<{ source_type: string; source_id: string; amount_cents: string }>(
      "SELECT source_type, source_id, amount_cents::text FROM account_postings WHERE household_id = $1 ORDER BY source_type, source_id, source_revision", [household],
    )).rows;
    expect(rows.filter((row) => row.source_id === before)).toHaveLength(0);
    expect(rows.filter((row) => row.source_id === after).map((row) => row.amount_cents)).toEqual(['-200']);
    expect(rows.filter((row) => row.source_id === reversed).map((row) => row.amount_cents)).toEqual(['50', '-50']);
    expect(rows.filter((row) => row.source_id === loan).map((row) => row.amount_cents)).toEqual(['-300']);
    expect(rows.filter((row) => row.source_id === investment).map((row) => row.amount_cents)).toEqual(['-400']);
    expect(rows).toHaveLength(5);
    const author = await client.query<{ actor_user_id: string }>("SELECT actor_user_id FROM account_postings WHERE source_type = 'vault_movement' AND source_id = $1 AND source_revision = 1", [after]);
    expect(author.rows[0]?.actor_user_id).toBe(actor);
    await client.query("INSERT INTO account_opening_snapshots (household_id, account_id, balance_cents, as_of_date, actor_user_id) VALUES ($1, $2, 0, DATE '2026-01-31', $3)", [household, laterAccount, randomUUID()]);
    const laterPosts = (await client.query<{ amount_cents: string }>("SELECT amount_cents::text FROM account_postings WHERE source_type = 'vault_movement' AND source_id = $1", [laterMovement])).rows;
    expect(laterPosts.map((row) => row.amount_cents)).toEqual(['-125']);
  } finally {
    await client.end().catch(() => undefined);
    await admin.query(`DROP DATABASE IF EXISTS ${quote(name)} WITH (FORCE)`).catch(() => undefined);
    await admin.end();
    await rm(oldDirectory, { recursive: true, force: true });
  }
});
