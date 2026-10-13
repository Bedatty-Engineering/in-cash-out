import { Pool, type PoolClient, type QueryResult, type QueryResultRow } from 'pg';

import type { AuthenticatedUser } from './auth';

let pool: Pool | undefined;

function getPool(): Pool {
  const connectionString = process.env['APP_DATABASE_URL'];
  if (connectionString === undefined) throw new Error('APP_DATABASE_URL is required');
  pool ??= new Pool({ connectionString, max: 10 });
  return pool;
}

export async function withUserDatabaseContext<T>(
  user: AuthenticatedUser,
  operation: (client: PoolClient) => Promise<T>,
): Promise<T> {
  const client = await getPool().connect();
  let transactionOpen = false;
  try {
    await client.query('BEGIN');
    transactionOpen = true;
    await client.query('SET LOCAL ROLE app_authenticated');
    await client.query("SELECT set_config('request.jwt.claim.sub', $1, true)", [user.userId]);
    const result = await operation(client);
    await client.query('COMMIT');
    transactionOpen = false;
    return result;
  } catch (error: unknown) {
    if (transactionOpen) await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
}

export async function queryAsUser<Row extends QueryResultRow = QueryResultRow>(
  user: AuthenticatedUser,
  query: string,
  values: readonly unknown[] = [],
): Promise<QueryResult<Row>> {
  return withUserDatabaseContext(user, (client) => client.query<Row>(query, [...values]));
}

export async function closeDatabasePool(): Promise<void> {
  const currentPool = pool;
  pool = undefined;
  if (currentPool !== undefined) await currentPool.end();
}
