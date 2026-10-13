import { createHash } from 'node:crypto';
import { readFile, readdir } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { Client } from 'pg';

const MIGRATION_FILE_PATTERN = /^\d{4}_[a-z0-9][a-z0-9_-]*(?:\.nontransactional)?\.sql$/i;
const MIGRATION_LOCK_KEY = '7160871862105984201';
// This exact pair is accepted because 0016 reapplies the intended guard behavior for databases that ran the earlier 0014 body.
const APPROVED_LEGACY_MIGRATION_CHECKSUMS = [
  {
    name: '0014_fund_pix.sql',
    recordedChecksum: '153e387957f420ab807fbe6bbc572c8a45696f7e8228764f2148e85400adcc70',
    currentChecksum: '6d940e66f72857dc5cbcb3f26a32a8b7260739988fb476b22b0cd6fcb8d7fa6f',
  },
] as const;

export interface MigrationRunnerOptions {
  readonly databaseUrl: string;
  readonly migrationsDirectory: string;
}

export interface MigrationResult {
  readonly applied: readonly string[];
  readonly skipped: readonly string[];
}

export class MigrationChecksumMismatchError extends Error {
  constructor(
    readonly migrationName: string,
    readonly recordedChecksum: string,
    readonly currentChecksum: string,
  ) {
    super(`Migration checksum mismatch: ${migrationName}`);
    this.name = 'MigrationChecksumMismatchError';
  }
}

interface Migration {
  readonly checksum: string;
  readonly concurrentIndex: ConcurrentIndexRecovery | null;
  readonly name: string;
  readonly transactional: boolean;
  readonly sql: string;
}

interface ConcurrentIndexRecovery {
  readonly columns: readonly string[];
  readonly indexName: string;
  readonly tableName: string;
  readonly unique: boolean;
}

interface ConcurrentIndexState {
  readonly columns: readonly string[];
  readonly hasNoExpressions: boolean;
  readonly hasNoPredicate: boolean;
  readonly indexName: string;
  readonly isReady: boolean;
  readonly isUnique: boolean;
  readonly isValid: boolean;
  readonly method: string;
  readonly schemaName: string;
  readonly tableName: string;
}

function parseConcurrentIndexRecovery(sql: string, name: string): ConcurrentIndexRecovery | null {
  const indexes = [...sql.matchAll(/\bCREATE\s+(UNIQUE\s+)?INDEX\s+CONCURRENTLY\s+(?:IF\s+NOT\s+EXISTS\s+)?([a-z_][a-z0-9_]*)\s+ON\s+([a-z_][a-z0-9_]*)\s*\(([^)]+)\)/gim)];
  if (indexes.length === 0) return null;
  if (indexes.length !== 1 || !name.endsWith('.nontransactional.sql')) {
    throw new Error(`Concurrent index migrations must contain one unqualified index creation: ${name}`);
  }
  const directive = indexes[0];
  const indexName = directive?.[2];
  const tableName = directive?.[3];
  const columns = directive?.[4]?.split(',').map((column) => column.trim());
  if (
    directive === undefined || indexName === undefined || tableName === undefined ||
    columns === undefined || columns.length === 0 || columns.some((column) => !/^[a-z_][a-z0-9_]*$/i.test(column))
  ) {
    throw new Error(`Invalid concurrent-index recovery directive: ${name}`);
  }
  return { columns, indexName, tableName, unique: directive[1] !== undefined };
}

async function concurrentIndexState(
  client: Client,
  indexName: string,
): Promise<ConcurrentIndexState | undefined> {
  const result = await client.query<ConcurrentIndexState>(
    `SELECT index_class.relname AS "indexName", table_class.relname AS "tableName",
       index_namespace.nspname AS "schemaName", index_row.indisvalid AS "isValid",
       index_row.indisready AS "isReady", index_row.indisunique AS "isUnique",
       index_row.indpred IS NULL AS "hasNoPredicate",
       index_row.indexprs IS NULL AS "hasNoExpressions", access_method.amname AS method,
       ARRAY(SELECT attribute.attname::text
         FROM unnest(index_row.indkey) WITH ORDINALITY AS key(attnum, position)
         JOIN pg_attribute attribute
           ON attribute.attrelid = index_row.indrelid AND attribute.attnum = key.attnum
         ORDER BY key.position) AS columns
     FROM pg_index index_row
     JOIN pg_class index_class ON index_class.oid = index_row.indexrelid
     JOIN pg_namespace index_namespace ON index_namespace.oid = index_class.relnamespace
     JOIN pg_class table_class ON table_class.oid = index_row.indrelid
     JOIN pg_am access_method ON access_method.oid = index_class.relam
     WHERE index_namespace.nspname = current_schema() AND index_class.relname = $1`,
    [indexName],
  );
  return result.rows[0];
}

async function prepareConcurrentIndexRetry(client: Client, expected: ConcurrentIndexRecovery): Promise<void> {
  const actual = await concurrentIndexState(client, expected.indexName);
  if (actual === undefined) return;
  if (!actual.isValid || !actual.isReady) {
    await client.query(
      `DROP INDEX CONCURRENTLY IF EXISTS ${quoteIdentifier(actual.schemaName)}.${quoteIdentifier(actual.indexName)}`,
    );
    return;
  }
  assertConcurrentIndexMatches(actual, expected);
}

function assertConcurrentIndexMatches(actual: ConcurrentIndexState | undefined, expected: ConcurrentIndexRecovery): void {
  if (
    actual === undefined || !actual.isValid || !actual.isReady || actual.tableName !== expected.tableName ||
    actual.method !== 'btree' || actual.isUnique !== expected.unique || !actual.hasNoPredicate ||
    !actual.hasNoExpressions || actual.columns.join(',') !== expected.columns.join(',')
  ) {
    throw new Error(`Concurrent index is missing, invalid, or differs from its migration: ${JSON.stringify({ actual, expected })}`);
  }
}

function quoteIdentifier(identifier: string): string {
  return `"${identifier.replaceAll('"', '""')}"`;
}

async function readMigrations(directory: string): Promise<readonly Migration[]> {
  const names = (await readdir(directory))
    .filter((name) => MIGRATION_FILE_PATTERN.test(name))
    .sort((left, right) => left.localeCompare(right, 'en'));

  return Promise.all(
    names.map(async (name) => {
      const sql = await readFile(join(directory, name), 'utf8');
      return {
        checksum: createHash('sha256').update(sql).digest('hex'),
        concurrentIndex: parseConcurrentIndexRecovery(sql, name),
        name,
        transactional: !name.endsWith('.nontransactional.sql'),
        sql,
      };
    }),
  );
}

export async function runMigrations(
  options: MigrationRunnerOptions,
): Promise<MigrationResult> {
  const client = new Client({ connectionString: options.databaseUrl });
  const migrations = await readMigrations(options.migrationsDirectory);
  const applied: string[] = [];
  const skipped: string[] = [];

  await client.connect();
  try {
    await client.query('SELECT pg_advisory_lock($1::bigint)', [MIGRATION_LOCK_KEY]);
    await client.query(`
      CREATE TABLE IF NOT EXISTS schema_migrations (
        name text PRIMARY KEY,
        checksum text NOT NULL,
        applied_at timestamptz NOT NULL DEFAULT clock_timestamp()
      )
    `);

    for (const migration of migrations) {
      const history = await client.query<{ readonly checksum: string }>(
        'SELECT checksum FROM schema_migrations WHERE name = $1',
        [migration.name],
      );
      const recordedChecksum = history.rows[0]?.checksum;

      if (recordedChecksum !== undefined) {
        if (recordedChecksum !== migration.checksum) {
          const approvedLegacyChecksum = APPROVED_LEGACY_MIGRATION_CHECKSUMS.some(
            (entry) => entry.name === migration.name &&
              entry.recordedChecksum === recordedChecksum &&
              entry.currentChecksum === migration.checksum,
          );
          if (approvedLegacyChecksum) {
            skipped.push(migration.name);
            continue;
          }
          throw new MigrationChecksumMismatchError(
            migration.name,
            recordedChecksum,
            migration.checksum,
          );
        }
        skipped.push(migration.name);
        continue;
      }

      if (!migration.transactional) {
        if (migration.concurrentIndex !== null) {
          await prepareConcurrentIndexRetry(client, migration.concurrentIndex);
        }
        await client.query(migration.sql);
        if (migration.concurrentIndex !== null) {
          assertConcurrentIndexMatches(
            await concurrentIndexState(client, migration.concurrentIndex.indexName),
            migration.concurrentIndex,
          );
        }
        await client.query('BEGIN');
        try {
          await client.query(
            'INSERT INTO schema_migrations (name, checksum) VALUES ($1, $2)',
            [migration.name, migration.checksum],
          );
          await client.query('COMMIT');
          applied.push(migration.name);
        } catch (error: unknown) {
          await client.query('ROLLBACK');
          throw error;
        }
        continue;
      }

      await client.query('BEGIN');
      try {
        await client.query(migration.sql);
        await client.query(
          'INSERT INTO schema_migrations (name, checksum) VALUES ($1, $2)',
          [migration.name, migration.checksum],
        );
        await client.query('COMMIT');
        applied.push(migration.name);
      } catch (error: unknown) {
        await client.query('ROLLBACK');
        throw error;
      }
    }

    return { applied, skipped };
  } finally {
    await client
      .query('SELECT pg_advisory_unlock($1::bigint)', [MIGRATION_LOCK_KEY])
      .catch(() => undefined);
    await client.end();
  }
}

async function main(): Promise<void> {
  const databaseUrl = process.env['DATABASE_URL'];
  if (databaseUrl === undefined || databaseUrl.length === 0) {
    throw new Error('DATABASE_URL is required');
  }

  const result = await runMigrations({
    databaseUrl,
    migrationsDirectory: new URL('../migrations/', import.meta.url).pathname,
  });
  console.info(JSON.stringify({ event: 'migrations_complete', ...result }));
}

const entrypoint = process.argv[1];
if (
  entrypoint !== undefined &&
  fileURLToPath(import.meta.url) === resolve(entrypoint)
) {
  await main();
}
