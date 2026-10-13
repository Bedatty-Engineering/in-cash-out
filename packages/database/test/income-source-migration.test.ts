import { readFile, readdir } from 'node:fs/promises';
import { describe, expect, it } from 'vitest';

describe('participant income source migration', () => {
  it('removes the per-participant uniqueness constraint without changing existing rows', async () => {
    const migrationsDirectory = new URL('../migrations/', import.meta.url);
    const migrationName = '0029_multiple_participant_income_sources.sql';
    const files = await readdir(migrationsDirectory);
    expect(files).toContain(migrationName);

    const sql = await readFile(new URL(migrationName, migrationsDirectory), 'utf8');
    expect(sql).toMatch(/DROP INDEX IF EXISTS household_income_sources_participant_idx;/i);
    expect(sql).not.toMatch(/\bDELETE\s+FROM\s+household_income_sources\b/i);
  });

  it('adds the optional same-household PF-to-PJ link without changing existing records', async () => {
    const migrationsDirectory = new URL('../migrations/', import.meta.url);
    const migrationName = '0030_pf_company_income_allocation.sql';
    const files = await readdir(migrationsDirectory);
    expect(files).toContain(migrationName);

    const sql = await readFile(new URL(migrationName, migrationsDirectory), 'utf8');
    expect(sql).toMatch(/ADD COLUMN paying_company_source_id uuid/i);
    expect(sql).toMatch(/FOREIGN KEY\s*\(household_id,\s*paying_company_source_id\)/i);
    expect(sql).toMatch(/CREATE TRIGGER .*paying_company/i);
    expect(sql).not.toMatch(/\bUPDATE\s+household_income_sources\b/i);
  });

  it('adds optional gross and deductions fields with a guarded net calculation mode', async () => {
    const migrationsDirectory = new URL('../migrations/', import.meta.url);
    const migrationName = '0031_income_gross_deductions.sql';
    const files = await readdir(migrationsDirectory);
    expect(files).toContain(migrationName);

    const sql = await readFile(new URL(migrationName, migrationsDirectory), 'utf8');
    expect(sql).toMatch(/ADD COLUMN monthly_gross_amount_cents bigint/i);
    expect(sql).toMatch(/ADD COLUMN monthly_deductions_amount_cents bigint/i);
    expect(sql).toMatch(/net_calculation_mode/);
    expect(sql).toMatch(/monthly_net_amount_cents\s*=\s*monthly_gross_amount_cents\s*-\s*COALESCE\(monthly_deductions_amount_cents,\s*0\)/i);
    expect(sql).not.toMatch(/\bUPDATE\s+household_income_sources\b/i);
  });

  it('adds an empty named deduction list without rewriting existing income sources', async () => {
    const migrationsDirectory = new URL('../migrations/', import.meta.url);
    const migrationName = '0032_income_deduction_items.sql';
    const files = await readdir(migrationsDirectory);
    expect(files).toContain(migrationName);

    const sql = await readFile(new URL(migrationName, migrationsDirectory), 'utf8');
    expect(sql).toMatch(/ADD COLUMN monthly_deduction_items jsonb NOT NULL DEFAULT '\[\]'::jsonb/i);
    expect(sql).toMatch(/jsonb_typeof\(monthly_deduction_items\) = 'array'/i);
    expect(sql).not.toMatch(/\bUPDATE\s+household_income_sources\b/i);
  });
});
