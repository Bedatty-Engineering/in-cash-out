import { readFile, readdir } from 'node:fs/promises';
import { describe, expect, it } from 'vitest';

describe('Fund/Pix nullable due-date migration', () => {
  it('allows an unset due date without changing receivable records', async () => {
    const directory = new URL('../migrations/', import.meta.url);
    const migration = '0033_fund_pix_optional_due_date.sql';
    expect(await readdir(directory)).toContain(migration);

    const sql = await readFile(new URL(migration, directory), 'utf8');
    expect(sql).toMatch(/ALTER TABLE (?:public\.)?fund_pix_advances\s+ALTER COLUMN due_date DROP NOT NULL/i);
    expect(sql).toMatch(/NEW\.due_date IS DISTINCT FROM OLD\.due_date/i);
    expect(sql).not.toMatch(/\b(?:UPDATE|DELETE)\s+FROM\s+fund_pix_advances\b/i);
  });
});
