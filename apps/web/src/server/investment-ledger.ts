import type { PoolClient } from 'pg';

import { ApiError } from './resources';

export interface InvestmentRow extends Record<string, unknown> {
  readonly cursor_created_at?: string;
}

export function investmentDate(value: unknown): string {
  return value instanceof Date ? value.toISOString().slice(0, 10) : String(value).slice(0, 10);
}

export function investmentCents(value: unknown): number {
  const cents = BigInt(String(value));
  if (cents > BigInt(Number.MAX_SAFE_INTEGER) || cents < BigInt(Number.MIN_SAFE_INTEGER)) {
    throw new ApiError(422, 'Investment amount is outside the supported range');
  }
  return Number(cents);
}

export function investmentMovementDto(row: InvestmentRow) {
  const amountCents = investmentCents(row['amount_cents']);
  const completed = row['status'] === 'completed';
  const accountImpactCents = !completed || row['kind'] === 'valuation_adjustment' ? 0
    : row['kind'] === 'contribution' ? -amountCents : amountCents;
  return {
    id: row['id'], householdId: row['household_id'], kind: row['kind'], amountCents,
    movementDate: investmentDate(row['movement_date']), reason: row['reason'],
    investmentName: row['investment_name'], institutionName: row['institution_name'] ?? null, sourceAccountId: row['source_account_id'],
    destinationAccountId: row['destination_account_id'], accountName: row['account_name'] ?? null,
    accountImpactCents, status: row['status'], reversedAt: row['reversed_at'],
    reversalReason: row['reversal_reason'], createdAt: row['created_at'], updatedAt: row['updated_at'],
  };
}

export async function validateInvestmentBalance(client: PoolClient, householdId: string, affectedDate: string): Promise<void> {
  const result = await client.query<{ readonly lowest: string | null; readonly highest: string | null }>(
    `WITH prior AS (
       SELECT COALESCE(sum(CASE WHEN kind = 'withdrawal' THEN -amount_cents ELSE amount_cents END), 0)::numeric AS delta
       FROM investment_movements
       WHERE household_id = $1 AND status = 'completed' AND movement_date < $2::date
     ), daily AS (
       SELECT movement_date, sum(CASE WHEN kind = 'withdrawal' THEN -amount_cents ELSE amount_cents END)::numeric AS delta
       FROM investment_movements
       WHERE household_id = $1 AND status = 'completed' AND movement_date >= $2::date
       GROUP BY movement_date
     ), closing AS (
       SELECT prior.delta + sum(daily.delta) OVER (ORDER BY daily.movement_date) AS balance
       FROM prior CROSS JOIN daily
     ) SELECT min(balance)::text AS lowest, max(balance)::text AS highest FROM closing`,
    [householdId, affectedDate],
  );
  const { lowest, highest } = result.rows[0] ?? { lowest: null, highest: null };
  if (highest !== null && BigInt(highest) > BigInt(Number.MAX_SAFE_INTEGER)) {
    throw new ApiError(422, 'Investment balance is outside the supported amount range');
  }
  if (lowest !== null && BigInt(lowest) < 0n) {
    throw new ApiError(409, 'Investment daily balance would be negative');
  }
  try {
    await client.query('SET CONSTRAINTS investment_movements_validate_daily_balance IMMEDIATE');
  } catch (error: unknown) {
    if (typeof error === 'object' && error !== null && 'code' in error && error.code === '23514') {
      throw new ApiError(409, 'Investment daily balance would be negative or unsafe');
    }
    throw error;
  }
}
