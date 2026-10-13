import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { basename, join } from 'node:path';
import { createHash, randomUUID } from 'node:crypto';

import { Client } from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import {
  MigrationChecksumMismatchError,
  runMigrations,
} from '../src/migrate.js';

const databaseUrl = process.env['DATABASE_URL'];

if (databaseUrl === undefined) {
  throw new Error('DATABASE_URL is required for migration integration tests');
}

const migrationsDirectory = new URL('../migrations/', import.meta.url).pathname;
const databaseName = `migration_test_${randomUUID().replaceAll('-', '')}`;
const testDatabaseUrl = new URL(databaseUrl);
testDatabaseUrl.pathname = `/${databaseName}`;

const adminClient = new Client({ connectionString: databaseUrl });

function quoteIdentifier(identifier: string): string {
  return `"${identifier.replaceAll('"', '""')}"`;
}

async function countMigrationHistory(): Promise<number> {
  const client = new Client({ connectionString: testDatabaseUrl.toString() });
  await client.connect();
  try {
    const result = await client.query<{ readonly count: string }>(
      'SELECT count(*)::text AS count FROM schema_migrations',
    );
    return Number(result.rows[0]?.count ?? '-1');
  } finally {
    await client.end();
  }
}

beforeAll(async () => {
  await adminClient.connect();
  await adminClient.query(`CREATE DATABASE ${quoteIdentifier(databaseName)}`);
});

afterAll(async () => {
  await adminClient.query(
    `DROP DATABASE IF EXISTS ${quoteIdentifier(databaseName)} WITH (FORCE)`,
  );
  await adminClient.end();
});

describe('runMigrations', () => {
  it('applies ordered migrations once and records deterministic history', async () => {
    const first = await runMigrations({
      databaseUrl: testDatabaseUrl.toString(),
      migrationsDirectory,
    });
    const second = await runMigrations({
      databaseUrl: testDatabaseUrl.toString(),
      migrationsDirectory,
    });

    expect(first).toEqual({
      applied: [
        '0001_extensions_and_auth.sql',
        '0002_core_schema.sql',
        '0003_rls_and_audit.sql',
        '0004_gotrue_role_compatibility.sql',
        '0005_household_income_sources.sql',
        '0006_recurrence_rules.sql',
        '0007_food_budgets.sql',
        '0008_recurrence_worker.sql',
        '0009_recurrence_change_audit.sql',
        '0010_audit_entity_history_index.nontransactional.sql',
        '0011_recurrence_occurrence_history_cursor.nontransactional.sql',
        '0012_installment_plans.sql',
        '0013_vault_movements.sql',
        '0014_fund_pix.sql',
        '0015_transaction_payment_method.sql',
        '0016_fund_pix_guard_hardening.sql',
        '0017_investments.sql',
        '0018_investment_date_guards.sql',
        '0019_bound_investment_balance_validation.sql',
        '0020_account_opening_snapshots.sql',
        '0021_account_postings.sql',
        '0022_paid_settlement_dates_and_legacy_corrections.sql',
        '0023_account_transfers.sql',
        '0024_patrimonial_account_postings.sql',
        '0025_monthly_close_carryover_links.sql',
        '0026_monthly_close_revisions.sql',
        '0027_recurrence_close_guards.sql',
        '0028_recurrence_promotion_lock_order.sql',
        '0029_multiple_participant_income_sources.sql',
        '0030_pf_company_income_allocation.sql',
        '0031_income_gross_deductions.sql',
        '0032_income_deduction_items.sql',
        '0033_fund_pix_optional_due_date.sql',
        '0034_fund_pix_advance_edits.sql',
        '0035_fund_pix_permanent_removal.sql',
        '0036_account_manual_movements.sql',
        '0037_historical_loan_account_postings.sql',
        '0038_historical_loan_repayment_account_postings.sql',
        '0039_historical_vault_account_postings.sql',
        '0040_require_vault_account_snapshot.sql',
        '0041_edit_vault_movements.sql',
        '0042_investment_movement_permanent_removal.sql',
        '0043_vault_permanent_removal.sql',
        '0044_planned_investment_movements.sql',
        '0045_movement_only_investments.sql',
        '0046_variable_expense_recurrences.sql',
        '0047_recurrence_due_day_and_repeatable_occurrence_edits.sql',
        '0048_backfill_overdue_recurrence_occurrences.sql',
        '0049_permanently_delete_installment_plan.sql',
        '0050_scoped_permanent_deletion_guards.sql',
        '0051_recurring_food_budget_sources.sql',
        '0052_food_budget_source_history.sql',
        '0053_food_benefit_responsible_party.sql',
        '0054_food_benefit_monthly_amounts.sql',
      ],
      skipped: [],
    });
    expect(second).toEqual({
      applied: [],
      skipped: [
        '0001_extensions_and_auth.sql',
        '0002_core_schema.sql',
        '0003_rls_and_audit.sql',
        '0004_gotrue_role_compatibility.sql',
        '0005_household_income_sources.sql',
        '0006_recurrence_rules.sql',
        '0007_food_budgets.sql',
        '0008_recurrence_worker.sql',
        '0009_recurrence_change_audit.sql',
        '0010_audit_entity_history_index.nontransactional.sql',
        '0011_recurrence_occurrence_history_cursor.nontransactional.sql',
        '0012_installment_plans.sql',
        '0013_vault_movements.sql',
        '0014_fund_pix.sql',
        '0015_transaction_payment_method.sql',
        '0016_fund_pix_guard_hardening.sql',
        '0017_investments.sql',
        '0018_investment_date_guards.sql',
        '0019_bound_investment_balance_validation.sql',
        '0020_account_opening_snapshots.sql',
        '0021_account_postings.sql',
        '0022_paid_settlement_dates_and_legacy_corrections.sql',
        '0023_account_transfers.sql',
        '0024_patrimonial_account_postings.sql',
        '0025_monthly_close_carryover_links.sql',
        '0026_monthly_close_revisions.sql',
        '0027_recurrence_close_guards.sql',
        '0028_recurrence_promotion_lock_order.sql',
        '0029_multiple_participant_income_sources.sql',
        '0030_pf_company_income_allocation.sql',
        '0031_income_gross_deductions.sql',
        '0032_income_deduction_items.sql',
        '0033_fund_pix_optional_due_date.sql',
        '0034_fund_pix_advance_edits.sql',
        '0035_fund_pix_permanent_removal.sql',
        '0036_account_manual_movements.sql',
        '0037_historical_loan_account_postings.sql',
        '0038_historical_loan_repayment_account_postings.sql',
        '0039_historical_vault_account_postings.sql',
        '0040_require_vault_account_snapshot.sql',
        '0041_edit_vault_movements.sql',
        '0042_investment_movement_permanent_removal.sql',
        '0043_vault_permanent_removal.sql',
        '0044_planned_investment_movements.sql',
        '0045_movement_only_investments.sql',
        '0046_variable_expense_recurrences.sql',
        '0047_recurrence_due_day_and_repeatable_occurrence_edits.sql',
        '0048_backfill_overdue_recurrence_occurrences.sql',
        '0049_permanently_delete_installment_plan.sql',
        '0050_scoped_permanent_deletion_guards.sql',
        '0051_recurring_food_budget_sources.sql',
        '0052_food_budget_source_history.sql',
        '0053_food_benefit_responsible_party.sql',
        '0054_food_benefit_monthly_amounts.sql',
      ],
    });
    await expect(countMigrationHistory()).resolves.toBe(54);
  });

  it('accepts the known previously applied Fund/Pix checksum', async () => {
    const temporaryDirectory = await mkdtemp(join(tmpdir(), 'migrations-'));
    const legacyDatabaseName = `migration_legacy_${randomUUID().replaceAll('-', '')}`;
    const legacyDatabaseUrl = new URL(databaseUrl);
    legacyDatabaseUrl.pathname = `/${legacyDatabaseName}`;
    const migrationName = '0014_fund_pix.sql';
    const migrationSource = await readFile(join(migrationsDirectory, migrationName), 'utf8');
    const currentChecksum = createHash('sha256').update(migrationSource).digest('hex');
    const client = new Client({ connectionString: legacyDatabaseUrl.toString() });

    await adminClient.query(`CREATE DATABASE ${quoteIdentifier(legacyDatabaseName)}`);
    try {
      await writeFile(join(temporaryDirectory, migrationName), migrationSource);
      await client.connect();
      await client.query(`
        CREATE TABLE schema_migrations (
          name text PRIMARY KEY,
          checksum text NOT NULL,
          applied_at timestamptz NOT NULL DEFAULT clock_timestamp()
        )
      `);
      await client.query(
        'INSERT INTO schema_migrations (name, checksum) VALUES ($1, $2)',
        [migrationName, '153e387957f420ab807fbe6bbc572c8a45696f7e8228764f2148e85400adcc70'],
      );

      await expect(runMigrations({
        databaseUrl: legacyDatabaseUrl.toString(),
        migrationsDirectory: temporaryDirectory,
      })).resolves.toEqual({ applied: [], skipped: [migrationName] });
      expect(currentChecksum).toBe('6d940e66f72857dc5cbcb3f26a32a8b7260739988fb476b22b0cd6fcb8d7fa6f');
    } finally {
      await client.end();
      await adminClient.query(`DROP DATABASE IF EXISTS ${quoteIdentifier(legacyDatabaseName)} WITH (FORCE)`);
      await rm(temporaryDirectory, { force: true, recursive: true });
    }
  });

  it('runs marked index migrations outside a transaction', async () => {
    const temporaryDirectory = await mkdtemp(join(tmpdir(), 'migrations-'));
    const migrationName = '0011_concurrent_index_probe.nontransactional.sql';
    const indexName = 'migration_concurrent_audit_probe_idx';
    await writeFile(
      join(temporaryDirectory, migrationName),
      `CREATE INDEX CONCURRENTLY ${indexName} ON audit_events (id);`,
    );

    try {
      const result = await runMigrations({
        databaseUrl: testDatabaseUrl.toString(),
        migrationsDirectory: temporaryDirectory,
      });
      expect(result.applied).toEqual([migrationName]);
      const client = new Client({ connectionString: testDatabaseUrl.toString() });
      await client.connect();
      try {
        const index = await client.query<{ readonly indexname: string }>(
          'SELECT indexname FROM pg_indexes WHERE schemaname = current_schema() AND indexname = $1',
          [indexName],
        );
        expect(index.rows).toHaveLength(1);
      } finally {
        await client.query(`DROP INDEX IF EXISTS ${indexName}`);
        await client.end();
      }
    } finally {
      await rm(temporaryDirectory, { force: true, recursive: true });
    }
  });

  it('repairs an invalid concurrent index before retrying and recording migration history', async () => {
    const temporaryDirectory = await mkdtemp(join(tmpdir(), 'migrations-'));
    const migrationName = '0012_concurrent_index_retry.nontransactional.sql';
    const indexName = 'migration_retry_probe_idx';
    await writeFile(
      join(temporaryDirectory, migrationName),
      `CREATE UNIQUE INDEX CONCURRENTLY IF NOT EXISTS ${indexName} ON migration_retry_probe (probe_key);`,
    );
    const client = new Client({ connectionString: testDatabaseUrl.toString() });
    await client.connect();
    try {
      await client.query('CREATE TABLE migration_retry_probe (probe_key text NOT NULL)');
      await client.query("INSERT INTO migration_retry_probe (probe_key) VALUES ('duplicate'), ('duplicate')");
      await expect(runMigrations({
        databaseUrl: testDatabaseUrl.toString(),
        migrationsDirectory: temporaryDirectory,
      })).rejects.toThrow();
      const invalidIndex = await client.query<{ readonly indisvalid: boolean }>(
        `SELECT index_row.indisvalid FROM pg_index index_row
         JOIN pg_class index_class ON index_class.oid = index_row.indexrelid
         WHERE index_class.relname = $1`,
        [indexName],
      );
      expect(invalidIndex.rows[0]?.indisvalid).toBe(false);
      await client.query("DELETE FROM migration_retry_probe WHERE ctid IN (SELECT ctid FROM migration_retry_probe LIMIT 1)");

      const result = await runMigrations({
        databaseUrl: testDatabaseUrl.toString(),
        migrationsDirectory: temporaryDirectory,
      });
      expect(result.applied).toEqual([migrationName]);
      const validIndex = await client.query<{ readonly indisvalid: boolean; readonly columns: readonly string[] }>(
        `SELECT index_row.indisvalid,
           ARRAY(SELECT attribute.attname::text FROM unnest(index_row.indkey) WITH ORDINALITY AS key(attnum, position)
             JOIN pg_attribute attribute ON attribute.attrelid = index_row.indrelid AND attribute.attnum = key.attnum
             ORDER BY key.position) AS columns
         FROM pg_index index_row JOIN pg_class index_class ON index_class.oid = index_row.indexrelid
         WHERE index_class.relname = $1`,
        [indexName],
      );
      expect(validIndex.rows[0]).toEqual({ indisvalid: true, columns: ['probe_key'] });
      const history = await client.query('SELECT 1 FROM schema_migrations WHERE name = $1', [migrationName]);
      expect(history.rowCount).toBe(1);
    } finally {
      await client.query(`DROP TABLE IF EXISTS migration_retry_probe`);
      await client.end();
      await rm(temporaryDirectory, { force: true, recursive: true });
    }
  });

  it('rejects a changed migration after it has been applied', async () => {
    const temporaryDirectory = await mkdtemp(join(tmpdir(), 'migrations-'));
    const migrationName = '0001_extensions_and_auth.sql';
    const source = await readFile(join(migrationsDirectory, migrationName), 'utf8');
    await writeFile(join(temporaryDirectory, migrationName), source);

    try {
      await runMigrations({
        databaseUrl: testDatabaseUrl.toString(),
        migrationsDirectory: temporaryDirectory,
      });
      await writeFile(
        join(temporaryDirectory, migrationName),
        `${source}\n-- checksum mismatch\n`,
      );

      await expect(
        runMigrations({
          databaseUrl: testDatabaseUrl.toString(),
          migrationsDirectory: temporaryDirectory,
        }),
      ).rejects.toBeInstanceOf(MigrationChecksumMismatchError);
    } finally {
      await rm(temporaryDirectory, { force: true, recursive: true });
    }
  });

  it('serializes concurrent runners with an advisory lock', async () => {
    const temporaryDirectory = await mkdtemp(join(tmpdir(), 'migrations-'));
    const migrationName = `0002_${basename(temporaryDirectory)}.sql`;
    await writeFile(
      join(temporaryDirectory, migrationName),
      'CREATE TABLE advisory_lock_probe (id integer PRIMARY KEY);',
    );

    try {
      const results = await Promise.all([
        runMigrations({
          databaseUrl: testDatabaseUrl.toString(),
          migrationsDirectory: temporaryDirectory,
        }),
        runMigrations({
          databaseUrl: testDatabaseUrl.toString(),
          migrationsDirectory: temporaryDirectory,
        }),
      ]);

      expect(results.flatMap((result) => result.applied)).toEqual([migrationName]);
      expect(results.flatMap((result) => result.skipped)).toEqual([migrationName]);
      await expect(countMigrationHistory()).resolves.toBe(50);
    } finally {
      await rm(temporaryDirectory, { force: true, recursive: true });
    }
  });
});
