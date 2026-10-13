import {
  calculateRealizedMonthlySummary,
  type RealizedTransaction,
} from './monthly-summary.ts';
import {
  calculateVaultBalanceCents,
  type VaultMovementAmount,
} from './vault.ts';

interface DashboardTransactionBase {
  readonly type: 'income' | 'expense' | 'transfer' | 'contribution' | 'withdrawal';
  readonly paymentMethod?: 'pix' | 'food_benefit_card' | 'credit_card' | 'other';
  readonly amountCents: number;
  readonly competence: string;
  readonly categoryName?: string;
}

export type DashboardTransaction = DashboardTransactionBase & (
  | { readonly status: 'paid'; readonly settledAt: string }
  | { readonly status: 'planned' | 'pending' | 'overdue' | 'cancelled'; readonly settledAt?: string }
);

export interface DatedVaultMovement extends VaultMovementAmount {
  readonly movementDate: string;
}

export interface DashboardFundPixRepayment {
  readonly amountCents: number;
  readonly paidAt: string;
  readonly status: 'paid' | 'reversed';
}

export interface DashboardFundPixAdvance {
  readonly principalCents: number;
  readonly advanceDate: string;
  readonly status: 'open' | 'partially_repaid' | 'repaid' | 'overdue' | 'planned' | 'pending' | 'cancelled' | 'reversed';
  readonly repayments: readonly DashboardFundPixRepayment[];
}

export interface InvestmentOpening {
  readonly asOfDate: string;
  readonly balanceCents: number;
}

export interface InvestmentMovement {
  readonly kind: 'contribution' | 'withdrawal' | 'valuation_adjustment';
  readonly amountCents: number;
  readonly movementDate: string;
  readonly status: 'completed' | 'reversed';
}

export interface DashboardMonthlyInput {
  readonly competence: string;
  readonly transactions: readonly DashboardTransaction[];
  readonly vaultMovements: readonly DatedVaultMovement[];
  readonly fundPixAdvances: readonly DashboardFundPixAdvance[];
  readonly investmentOpening?: InvestmentOpening;
  readonly investmentMovements: readonly InvestmentMovement[];
}

export interface DashboardForecastTotals {
  readonly totalIncomeCents: number;
  readonly totalExpenseCents: number;
}

export interface DashboardForecast {
  readonly planned: DashboardForecastTotals;
  readonly pending: DashboardForecastTotals;
  readonly remaining: DashboardForecastTotals;
  readonly projected: DashboardForecastTotals & { readonly resultCents: number };
}

export interface DashboardMonthlyResult {
  readonly totalIncomeCents: number;
  readonly totalExpenseCents: number;
  readonly resultCents: number;
  readonly foodExpenseCents: number;
  readonly nonFoodExpenseCents: number;
  readonly vaultBalanceCents: number;
  readonly pixOutflowCents: number;
  readonly loanOutstandingPrincipalCents: number;
  readonly investmentBalanceCents: number | null;
  readonly forecast: DashboardForecast;
}

export function calculateDashboardForecast(
  realized: DashboardForecastTotals,
  planned: DashboardForecastTotals,
  pending: DashboardForecastTotals,
): DashboardForecast {
  for (const bucket of [realized, planned, pending]) {
    assertNonnegativeCents(bucket.totalIncomeCents, 'Forecast income');
    assertNonnegativeCents(bucket.totalExpenseCents, 'Forecast expense');
  }
  const remaining = {
    totalIncomeCents: checkedAdd(planned.totalIncomeCents, pending.totalIncomeCents),
    totalExpenseCents: checkedAdd(planned.totalExpenseCents, pending.totalExpenseCents),
  };
  const totalIncomeCents = checkedAdd(realized.totalIncomeCents, remaining.totalIncomeCents);
  const totalExpenseCents = checkedAdd(realized.totalExpenseCents, remaining.totalExpenseCents);
  return {
    planned,
    pending,
    remaining,
    projected: {
      totalIncomeCents,
      totalExpenseCents,
      resultCents: checkedAdd(totalIncomeCents, -totalExpenseCents),
    },
  };
}

export function calculateDashboardMonthly(input: DashboardMonthlyInput): DashboardMonthlyResult {
  assertCompetence(input.competence);
  const periodEnd = `${input.competence}-${new Date(Date.UTC(
    Number(input.competence.slice(0, 4)),
    Number(input.competence.slice(5, 7)),
    0,
  )).getUTCDate().toString().padStart(2, '0')}`;

  for (const transaction of input.transactions) {
    assertCompetence(transaction.competence);
    assertPositiveCents(transaction.amountCents, 'Transaction amount');
    if (transaction.status === 'paid') assertTimestamp(transaction.settledAt);
  }

  const ordinary = input.transactions.filter(isOrdinaryRealizedTransaction);
  const summary = calculateRealizedMonthlySummary(input.competence, ordinary);
  const planned = { totalIncomeCents: 0, totalExpenseCents: 0 };
  const pending = { totalIncomeCents: 0, totalExpenseCents: 0 };
  for (const transaction of input.transactions) {
    if (transaction.competence !== input.competence ||
      (transaction.type !== 'income' && transaction.type !== 'expense') ||
      (transaction.status !== 'planned' && transaction.status !== 'pending')) continue;
    const bucket = transaction.status === 'planned' ? planned : pending;
    const key = transaction.type === 'income' ? 'totalIncomeCents' : 'totalExpenseCents';
    bucket[key] = checkedAdd(bucket[key], transaction.amountCents);
  }
  const forecast = calculateDashboardForecast(summary, planned, pending);
  let pixOutflowCents = 0;
  for (const transaction of input.transactions) {
    if (transaction.competence === input.competence && transaction.status === 'paid' &&
      transaction.paymentMethod === 'pix' && (transaction.type === 'expense' || transaction.type === 'transfer')) {
      pixOutflowCents = checkedAdd(pixOutflowCents, transaction.amountCents);
    }
  }
  let foodExpenseCents = 0;
  for (const transaction of input.transactions) {
    if (transaction.type === 'expense' && transaction.categoryName === 'Food' &&
      transaction.status === 'paid' && transaction.competence === input.competence) {
      foodExpenseCents = checkedAdd(foodExpenseCents, transaction.amountCents);
    }
  }

  const vaultThroughPeriod: VaultMovementAmount[] = [];
  for (const movement of input.vaultMovements) {
    assertDate(movement.movementDate, 'Vault movement date');
    assertPositiveCents(movement.amountCents, 'Vault movement amount');
    if (movement.movementDate <= periodEnd) vaultThroughPeriod.push(movement);
  }
  const vaultBalanceCents = calculateVaultBalanceCents(vaultThroughPeriod);

  let loanOutstandingPrincipalCents = 0;
  for (const advance of input.fundPixAdvances) {
    assertDate(advance.advanceDate, 'Fund/Pix advance date');
    assertPositiveCents(advance.principalCents, 'Fund/Pix principal');
    for (const repayment of advance.repayments) {
      assertDate(repayment.paidAt, 'Fund/Pix repayment date');
      assertPositiveCents(repayment.amountCents, 'Fund/Pix repayment amount');
      if (repayment.paidAt < advance.advanceDate) {
        throw new RangeError('Fund/Pix repayment cannot precede its advance');
      }
    }
    if (advance.advanceDate > periodEnd || !isActualAdvance(advance.status)) continue;
    let repaidCents = 0;
    for (const repayment of advance.repayments) {
      if (repayment.status === 'paid' && repayment.paidAt <= periodEnd) {
        repaidCents = checkedAdd(repaidCents, repayment.amountCents);
      }
    }
    if (repaidCents > advance.principalCents) {
      throw new RangeError('Fund/Pix repayments cannot exceed the principal');
    }
    loanOutstandingPrincipalCents = checkedAdd(
      loanOutstandingPrincipalCents,
      advance.principalCents - repaidCents,
    );
  }

  const investmentChangesByDate = new Map<string, bigint>();
  for (const movement of input.investmentMovements) {
    assertDate(movement.movementDate, 'Investment movement date');
    if (movement.kind === 'valuation_adjustment') {
      if (!Number.isSafeInteger(movement.amountCents) || movement.amountCents === 0) {
        throw new RangeError('Investment valuation adjustment must be a nonzero safe integer');
      }
    } else {
      assertPositiveCents(movement.amountCents, 'Investment movement amount');
    }
    if (movement.status !== 'completed') continue;
    const change = movement.kind === 'withdrawal' ? -BigInt(movement.amountCents) : BigInt(movement.amountCents);
    investmentChangesByDate.set(
      movement.movementDate,
      (investmentChangesByDate.get(movement.movementDate) ?? 0n) + change,
    );
  }
  let investmentBalanceCents = 0;
  let investmentBalance = 0n;
  for (const date of [...investmentChangesByDate.keys()].sort()) {
    investmentBalance += investmentChangesByDate.get(date)!;
    if (investmentBalance < 0n) throw new RangeError('Investment closing balance cannot be negative');
    if (investmentBalance > BigInt(Number.MAX_SAFE_INTEGER)) throw new RangeError('Monetary aggregation overflow');
    if (date <= periodEnd) investmentBalanceCents = Number(investmentBalance);
  }

  return {
    ...summary,
    foodExpenseCents,
    nonFoodExpenseCents: summary.totalExpenseCents - foodExpenseCents,
    vaultBalanceCents,
    pixOutflowCents,
    loanOutstandingPrincipalCents,
    investmentBalanceCents,
    forecast,
  };
}

function isActualAdvance(status: DashboardFundPixAdvance['status']): boolean {
  return status === 'open' || status === 'partially_repaid' || status === 'repaid' || status === 'overdue';
}

function isOrdinaryRealizedTransaction(
  transaction: DashboardTransaction,
): transaction is DashboardTransaction & RealizedTransaction {
  return (transaction.type === 'income' || transaction.type === 'expense') &&
    (transaction.status === 'paid' || transaction.status === 'cancelled');
}

function assertCompetence(value: string): void {
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(value)) {
    throw new RangeError('competence must be a valid YYYY-MM value');
  }
}

function assertDate(value: string, label: string): void {
  const parsed = new Date(`${value}T00:00:00.000Z`);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value) ||
    !Number.isFinite(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== value) {
    throw new RangeError(`${label} must be a valid ISO calendar date`);
  }
}

function assertTimestamp(value: string | undefined): void {
  const parsed = value === undefined ? NaN : Date.parse(value);
  if (value === undefined ||
    !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?Z$/.test(value) ||
    !Number.isFinite(parsed) ||
    new Date(parsed).toISOString().slice(0, 10) !== value.slice(0, 10)) {
    throw new RangeError('Paid transactions require a valid settlement date');
  }
}

function assertPositiveCents(value: number, label: string): void {
  if (!Number.isSafeInteger(value) || value <= 0) {
    throw new RangeError(`${label} must be a positive safe integer`);
  }
}

function assertNonnegativeCents(value: number, label: string): void {
  if (!Number.isSafeInteger(value) || value < 0) {
    throw new RangeError(`${label} must be a nonnegative safe integer`);
  }
}

function checkedAdd(total: number, change: number): number {
  const result = total + change;
  if (!Number.isSafeInteger(result)) throw new RangeError('Monetary aggregation overflow');
  return result;
}
