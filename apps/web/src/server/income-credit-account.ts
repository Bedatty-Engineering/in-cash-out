import type { PoolClient } from 'pg';

export async function isValidMonthlyCreditAccount(client: PoolClient, householdId: string, accountId: string): Promise<boolean> {
  const result = await client.query(
    `SELECT account.id
     FROM accounts AS account
     JOIN account_opening_snapshots AS opening
       ON opening.household_id = account.household_id AND opening.account_id = account.id
     WHERE account.household_id = $1 AND account.id = $2 AND account.active
       AND account.deleted_at IS NULL AND account.balance_class = 'asset'
       AND opening.as_of_date < (date_trunc('month', clock_timestamp() AT TIME ZONE 'America/Sao_Paulo') + interval '1 month')::date`,
    [householdId, accountId],
  );
  return result.rows[0] !== undefined;
}
