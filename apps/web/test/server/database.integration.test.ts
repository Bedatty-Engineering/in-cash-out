import { randomUUID } from 'node:crypto';

import { Client } from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { queryAsUser, withUserDatabaseContext } from '../../src/server/database.js';
import { runMigrations } from '../../../../packages/database/src/migrate.js';

const databaseUrl = process.env['DATABASE_URL'];
if (databaseUrl === undefined) throw new Error('DATABASE_URL is required for database integration tests');

const databaseName = `web_context_${randomUUID().replaceAll('-', '')}`;
const adminUrl = new URL(databaseUrl);
const testUrl = new URL(databaseUrl);
testUrl.pathname = `/${databaseName}`;
const appUrl = new URL(testUrl);
appUrl.username = 'app_runtime';
appUrl.password = 'local-only-app-password';
process.env['APP_DATABASE_URL'] = appUrl.toString();

function quoteIdentifier(identifier: string): string {
  return `"${identifier.replaceAll('"', '""')}"`;
}

const admin = new Client({ connectionString: databaseUrl });
const setup = new Client({ connectionString: testUrl.toString() });

beforeAll(async () => {
  await admin.connect();
  await admin.query(`CREATE DATABASE ${quoteIdentifier(databaseName)}`);
  await runMigrations({
    databaseUrl: testUrl.toString(),
    migrationsDirectory: new URL('../../../../packages/database/migrations/', import.meta.url).pathname,
  });
  await setup.connect();
});

afterAll(async () => {
  await setup.end();
  const { closeDatabasePool } = await import('../../src/server/database.js');
  await closeDatabasePool();
  await admin.query(`DROP DATABASE IF EXISTS ${quoteIdentifier(databaseName)} WITH (FORCE)`);
  await admin.end();
});

describe('user database context', () => {
  it('applies the user identity transaction-locally and enforces household RLS', async () => {
    const householdOne = randomUUID();
    const householdTwo = randomUUID();
    const userOne = randomUUID();
    const userTwo = randomUUID();
    await setup.query('INSERT INTO households (id, name) VALUES ($1, $2), ($3, $4)', [
      householdOne, 'Sample context household one', householdTwo, 'Sample context household two',
    ]);
    await setup.query(
      "INSERT INTO household_members (household_id, user_id, role) VALUES ($1, $2, 'member'), ($3, $4, 'member')",
      [householdOne, userOne, householdTwo, userTwo],
    );
    await setup.query(
      "INSERT INTO accounts (household_id, name, type) VALUES ($1, 'Visible sample account', 'checking'), ($2, 'Hidden sample account', 'checking')",
      [householdOne, householdTwo],
    );

    const visible = await queryAsUser<{ readonly name: string }>(
      { userId: userOne },
      'SELECT name FROM accounts ORDER BY name',
    );
    expect(visible.rows.map(({ name }) => name)).toEqual(['Visible sample account']);

    const secondUserClaims = await withUserDatabaseContext({ userId: userTwo }, async (client) => {
      const result = await client.query<{ readonly user_id: string }>(
        "SELECT current_setting('request.jwt.claim.sub', true) AS user_id",
      );
      return result.rows[0]?.user_id;
    });
    expect(secondUserClaims).toBe(userTwo);
  });

  it('rolls back failed operations and does not leak transaction state', async () => {
    const userId = randomUUID();
    await expect(
      withUserDatabaseContext({ userId }, async (client) => {
        await client.query("SELECT set_config('request.jwt.claim.sub', 'overridden', true)");
        throw new Error('Sample operation failure');
      }),
    ).rejects.toThrow('Sample operation failure');

    const result = await queryAsUser<{ readonly user_id: string }>(
      { userId },
      "SELECT current_setting('request.jwt.claim.sub', true) AS user_id",
    );
    expect(result.rows[0]?.user_id).toBe(userId);
  });
});
