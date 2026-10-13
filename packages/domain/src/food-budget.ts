export type FoodBudgetTransactionStatus =
  | 'planned'
  | 'pending'
  | 'paid'
  | 'overdue'
  | 'cancelled';

export type FoodBudgetThreshold = 80 | 100;

export interface FoodBudgetTransaction {
  readonly type: 'expense';
  readonly categoryName: string;
  readonly competence: string;
  readonly status: FoodBudgetTransactionStatus;
  readonly amountCents: number;
}

export interface FoodBudgetResult {
  readonly limitCents: number;
  readonly consumedCents: number;
  readonly availableCents: number;
  readonly consumptionPercent: number;
  readonly reachedThresholds: readonly FoodBudgetThreshold[];
}

export function calculateFoodBudget(
  competence: string,
  limitCents: number,
  transactions: readonly FoodBudgetTransaction[],
): FoodBudgetResult {
  assertValidCompetence(competence);
  if (!Number.isSafeInteger(limitCents) || limitCents <= 0) {
    throw new RangeError('limitCents must be a positive safe integer');
  }

  let consumedCents = 0;
  for (const transaction of transactions) {
    assertValidCompetence(transaction.competence);
    if (
      !Number.isSafeInteger(transaction.amountCents) ||
      transaction.amountCents <= 0
    ) {
      throw new RangeError('amountCents must be a positive safe integer');
    }

    if (
      transaction.type === 'expense' &&
      transaction.categoryName === 'Food' &&
      transaction.competence === competence &&
      transaction.status === 'paid'
    ) {
      consumedCents = checkedAdd(consumedCents, transaction.amountCents);
    }
  }

  const reachedThresholds: FoodBudgetThreshold[] = [];
  if (isThresholdReached(consumedCents, limitCents, 80)) {
    reachedThresholds.push(80);
  }
  if (isThresholdReached(consumedCents, limitCents, 100)) {
    reachedThresholds.push(100);
  }

  return {
    limitCents,
    consumedCents,
    availableCents: limitCents - consumedCents,
    consumptionPercent: (consumedCents / limitCents) * 100,
    reachedThresholds,
  };
}

function assertValidCompetence(value: string): void {
  const match = /^(\d{4})-(\d{2})$/.exec(value);
  if (match === null || Number(match[2]) < 1 || Number(match[2]) > 12) {
    throw new RangeError('competence must be a valid YYYY-MM value');
  }
}

function isThresholdReached(
  consumedCents: number,
  limitCents: number,
  threshold: FoodBudgetThreshold,
): boolean {
  return BigInt(consumedCents) * 100n >= BigInt(limitCents) * BigInt(threshold);
}

function checkedAdd(total: number, amountCents: number): number {
  const nextTotal = total + amountCents;
  if (!Number.isSafeInteger(nextTotal)) {
    throw new RangeError('Food budget aggregation overflow');
  }
  return nextTotal;
}
