interface RealizedTransactionBase {
  readonly type: 'income' | 'expense';
  readonly amountCents: number;
  readonly competence: string;
}

interface PaidRealizedTransaction extends RealizedTransactionBase {
  readonly status: 'paid';
  readonly settledAt: string;
}

interface CancelledRealizedTransaction extends RealizedTransactionBase {
  readonly status: 'cancelled';
  readonly settledAt?: string;
}

export type RealizedTransaction =
  | PaidRealizedTransaction
  | CancelledRealizedTransaction;

export interface RealizedMonthlySummary {
  readonly totalIncomeCents: number;
  readonly totalExpenseCents: number;
  readonly resultCents: number;
}

export function calculateRealizedMonthlySummary(
  competence: string,
  transactions: readonly RealizedTransaction[],
): RealizedMonthlySummary {
  transactions.forEach(assertValidTransaction);

  const realized = transactions.filter(
    (transaction) =>
      transaction.competence === competence && transaction.status === 'paid',
  );
  const totalIncomeCents = sumByType(realized, 'income');
  const totalExpenseCents = sumByType(realized, 'expense');

  return {
    totalIncomeCents,
    totalExpenseCents,
    resultCents: totalIncomeCents - totalExpenseCents,
  };
}

function sumByType(
  transactions: readonly RealizedTransaction[],
  type: RealizedTransaction['type'],
): number {
  return transactions
    .filter((transaction) => transaction.type === type)
    .reduce(
      (total, transaction) => checkedAdd(total, transaction.amountCents),
      0,
    );
}

function assertValidTransaction(transaction: RealizedTransaction): void {
  if (
    !Number.isSafeInteger(transaction.amountCents) ||
    transaction.amountCents <= 0
  ) {
    throw new RangeError('amountCents must be a safe positive integer');
  }

  if (
    transaction.status === 'paid' &&
    (typeof transaction.settledAt !== 'string' ||
      transaction.settledAt.length === 0)
  ) {
    throw new Error('Paid transactions require a settlement date');
  }
}

function checkedAdd(total: number, amountCents: number): number {
  const nextTotal = total + amountCents;

  if (!Number.isSafeInteger(nextTotal)) {
    throw new RangeError('Monetary aggregation overflow');
  }

  return nextTotal;
}
