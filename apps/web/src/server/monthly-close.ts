import type { PoolClient } from 'pg';

export async function withMonthlyCloseTransaction<T>(
  client: PoolClient,
  userId: string,
  householdId: string,
  competence: string,
  operation: () => Promise<T>,
): Promise<T> {
  const lockKeys = [
    `monthly-close-household:${householdId}`,
    `monthly-close:${householdId}:${competence}`,
  ];
  await client.query('COMMIT');
  const acquiredLocks: string[] = [];
  let transactionOpen = false;
  try {
    for (const lockKey of lockKeys) {
      await client.query('SELECT pg_advisory_lock(hashtextextended($1, 0))', [lockKey]);
      acquiredLocks.push(lockKey);
    }
    await client.query('BEGIN ISOLATION LEVEL REPEATABLE READ');
    transactionOpen = true;
    await client.query('SET LOCAL ROLE app_authenticated');
    await client.query("SELECT set_config('request.jwt.claim.sub', $1, true)", [userId]);
    const result = await operation();
    await client.query('COMMIT');
    transactionOpen = false;
    return result;
  } catch (error: unknown) {
    if (transactionOpen) await client.query('ROLLBACK');
    throw error;
  } finally {
    for (const lockKey of acquiredLocks.reverse()) {
      await client.query('SELECT pg_advisory_unlock(hashtextextended($1, 0))', [lockKey]);
    }
  }
}
