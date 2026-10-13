import {
  calculateDashboardForecast,
  type DashboardForecast,
  type DashboardMonthlyResult,
  type InvestmentMovement,
  type InvestmentOpening,
} from './dashboard-monthly.ts';

export interface AnnualInvestmentBalance {
  readonly competence: string;
  readonly balanceCents: number | null;
}

export function calculateAnnualInvestmentBalances(
  year: string,
  _legacyOpening: InvestmentOpening | undefined,
  movements: readonly InvestmentMovement[],
): readonly AnnualInvestmentBalance[] {
  if (!/^\d{4}$/.test(year)) throw new RangeError('Annual investment year must be valid');
  const changesByDate = new Map<string, bigint>();
  for (const movement of movements) {
    const date = movement.movementDate;
    assertInvestmentDate(date, 'Investment movement date');
    if (movement.kind === 'valuation_adjustment') {
      if (!Number.isSafeInteger(movement.amountCents) || movement.amountCents === 0) {
        throw new RangeError('Investment valuation adjustment must be a nonzero safe integer');
      }
    } else {
      assertInvestmentCents(movement.amountCents, true, 'Investment movement amount');
    }
    if (movement.status !== 'completed') continue;
    const change = movement.kind === 'withdrawal' ? -BigInt(movement.amountCents) : BigInt(movement.amountCents);
    changesByDate.set(date, (changesByDate.get(date) ?? 0n) + change);
  }
  const changes = [...changesByDate].sort(([left], [right]) => left.localeCompare(right));
  let balance = 0n;
  let nextChange = 0;
  const applyChange = (): void => {
    balance += changes[nextChange]![1];
    if (balance < 0n) throw new RangeError('Investment closing balance cannot be negative');
    if (balance > BigInt(Number.MAX_SAFE_INTEGER)) throw new RangeError('Monetary aggregation overflow');
    nextChange += 1;
  };
  const points = Array.from({ length: 12 }, (_, index) => {
    const competence = `${year}-${String(index + 1).padStart(2, '0')}`;
    const periodEnd = `${competence}-${new Date(Date.UTC(Number(year), index + 1, 0)).getUTCDate().toString().padStart(2, '0')}`;
    while (nextChange < changes.length && changes[nextChange]![0] <= periodEnd) applyChange();
    return {
      competence,
      balanceCents: Number(balance),
    };
  });
  while (nextChange < changes.length) applyChange();
  return points;
}

function assertInvestmentDate(value: string, label: string): void {
  const parsed = new Date(`${value}T00:00:00.000Z`);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value) ||
    !Number.isFinite(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== value) {
    throw new RangeError(`${label} must be a valid ISO calendar date`);
  }
}

function assertInvestmentCents(value: number, positive: boolean, label: string): void {
  if (!Number.isSafeInteger(value) || (positive ? value <= 0 : value < 0)) {
    throw new RangeError(`${label} must be a ${positive ? 'positive' : 'nonnegative'} safe integer`);
  }
}

export type DashboardAnnualMonth = Pick<DashboardMonthlyResult,
  'totalIncomeCents' | 'totalExpenseCents' | 'resultCents' |
  'foodExpenseCents' | 'nonFoodExpenseCents' | 'pixOutflowCents' | 'forecast'> & { readonly competence: string };

export type DashboardAnnualYearEndBalances = Pick<DashboardMonthlyResult,
  'vaultBalanceCents' | 'loanOutstandingPrincipalCents' | 'investmentBalanceCents'>;

export interface DashboardAnnualResult {
  readonly months: readonly DashboardAnnualMonth[];
  readonly flows: Pick<DashboardMonthlyResult,
    'totalIncomeCents' | 'totalExpenseCents' | 'resultCents' |
    'foodExpenseCents' | 'nonFoodExpenseCents' | 'pixOutflowCents'>;
  readonly forecast: DashboardForecast;
  readonly yearEndBalances: Pick<DashboardMonthlyResult,
    'vaultBalanceCents' | 'loanOutstandingPrincipalCents' | 'investmentBalanceCents'>;
}

export function calculateDashboardAnnual(
  year: string,
  months: readonly DashboardAnnualMonth[],
  yearEndBalances: DashboardAnnualYearEndBalances,
): DashboardAnnualResult {
  if (!/^\d{4}$/.test(year) || months.length !== 12) {
    throw new RangeError('Annual dashboard requires a valid year and twelve months');
  }
  const flows = {
    totalIncomeCents: 0, totalExpenseCents: 0, resultCents: 0,
    foodExpenseCents: 0, nonFoodExpenseCents: 0, pixOutflowCents: 0,
  };
  const planned = { totalIncomeCents: 0, totalExpenseCents: 0 };
  const pending = { totalIncomeCents: 0, totalExpenseCents: 0 };
  for (const [index, month] of months.entries()) {
    if (month.competence !== `${year}-${String(index + 1).padStart(2, '0')}`) {
      throw new RangeError('Annual dashboard months must be in calendar order');
    }
    for (const key of ['totalIncomeCents', 'totalExpenseCents', 'foodExpenseCents',
      'nonFoodExpenseCents', 'pixOutflowCents'] as const) {
      if (!Number.isSafeInteger(month[key]) || month[key] < 0) {
        throw new RangeError('Annual dashboard values must be nonnegative safe integer cents');
      }
      flows[key] += month[key];
      if (!Number.isSafeInteger(flows[key])) throw new RangeError('Monetary aggregation overflow');
    }
    if (month.totalExpenseCents !== month.foodExpenseCents + month.nonFoodExpenseCents ||
      month.resultCents !== month.totalIncomeCents - month.totalExpenseCents) {
      throw new RangeError('Monthly dashboard flow totals are inconsistent');
    }
    if (month.forecast === undefined) throw new RangeError('Monthly dashboard forecast is required');
    const expectedForecast = calculateDashboardForecast(month, month.forecast.planned, month.forecast.pending);
    for (const bucket of ['planned', 'pending', 'remaining', 'projected'] as const) {
      for (const key of ['totalIncomeCents', 'totalExpenseCents'] as const) {
        if (month.forecast[bucket][key] !== expectedForecast[bucket][key]) {
          throw new RangeError('Monthly dashboard forecast totals are inconsistent');
        }
      }
    }
    if (month.forecast.projected.resultCents !== expectedForecast.projected.resultCents) {
      throw new RangeError('Monthly dashboard forecast totals are inconsistent');
    }
    planned.totalIncomeCents = checkedAdd(planned.totalIncomeCents, month.forecast.planned.totalIncomeCents);
    planned.totalExpenseCents = checkedAdd(planned.totalExpenseCents, month.forecast.planned.totalExpenseCents);
    pending.totalIncomeCents = checkedAdd(pending.totalIncomeCents, month.forecast.pending.totalIncomeCents);
    pending.totalExpenseCents = checkedAdd(pending.totalExpenseCents, month.forecast.pending.totalExpenseCents);
  }
  flows.resultCents = flows.totalIncomeCents - flows.totalExpenseCents;
  if (!Number.isSafeInteger(flows.resultCents)) throw new RangeError('Monetary aggregation overflow');
  const forecast = calculateDashboardForecast(flows, planned, pending);
  if (!Number.isSafeInteger(yearEndBalances.vaultBalanceCents) ||
    !Number.isSafeInteger(yearEndBalances.loanOutstandingPrincipalCents) ||
    yearEndBalances.loanOutstandingPrincipalCents < 0 ||
    (yearEndBalances.investmentBalanceCents !== null &&
      (!Number.isSafeInteger(yearEndBalances.investmentBalanceCents) || yearEndBalances.investmentBalanceCents < 0))) {
    throw new RangeError('Annual dashboard year-end balances must be valid safe integer cents');
  }
  return {
    months,
    flows,
    forecast,
    yearEndBalances,
  };
}

function checkedAdd(total: number, change: number): number {
  const result = total + change;
  if (!Number.isSafeInteger(result)) throw new RangeError('Monetary aggregation overflow');
  return result;
}
