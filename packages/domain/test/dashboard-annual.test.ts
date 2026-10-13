import { describe, expect, it } from 'vitest';

import { calculateAnnualInvestmentBalances, calculateDashboardAnnual } from '../src/dashboard-annual.js';
import { calculateDashboardMonthly, type InvestmentMovement } from '../src/dashboard-monthly.js';

it('calculates twelve investment closing balances from one annual ledger', () => {
  expect(calculateAnnualInvestmentBalances('2026',
    { asOfDate: '2026-02-28', balanceCents: 1_000 },
    [{ kind: 'contribution', amountCents: 200, movementDate: '2026-03-01', status: 'completed' }],
  ).map((point) => point.balanceCents)).toEqual([
    0, 0, 200, 200, 200, 200,
    200, 200, 200, 200, 200, 200,
  ]);
});

describe('calculateAnnualInvestmentBalances', () => {
  it('matches all twelve monthly closes from movements, same-day netting, reversal, and carry-forward', () => {
    const opening = { asOfDate: '2026-02-28', balanceCents: 1_000 };
    const movements: InvestmentMovement[] = [
      { kind: 'withdrawal', amountCents: 1_100, movementDate: '2026-03-01', status: 'completed' },
      { kind: 'contribution', amountCents: 1_300, movementDate: '2026-03-01', status: 'completed' },
      { kind: 'valuation_adjustment', amountCents: 50, movementDate: '2026-03-31', status: 'completed' },
      { kind: 'withdrawal', amountCents: 900, movementDate: '2026-04-01', status: 'reversed' },
      { kind: 'withdrawal', amountCents: 100, movementDate: '2026-06-30', status: 'completed' },
    ];
    const actual = calculateAnnualInvestmentBalances('2026', opening, movements);
    expect(actual.map((point) => point.balanceCents)).toEqual([
      0, 0, 250, 250, 250, 150,
      150, 150, 150, 150, 150, 150,
    ]);
    expect(actual).toEqual(Array.from({ length: 12 }, (_, index) => {
      const competence = `2026-${String(index + 1).padStart(2, '0')}`;
      return {
        competence,
        balanceCents: calculateDashboardMonthly({
          competence, transactions: [], vaultMovements: [], fundPixAdvances: [],
          investmentOpening: opening, investmentMovements: movements,
        }).investmentBalanceCents,
      };
    }));
  });

  it('starts at zero without an opening and validates the supplied ledger', () => {
    expect(calculateAnnualInvestmentBalances('2026', undefined, [])).toEqual(
      Array.from({ length: 12 }, (_, index) => ({
        competence: `2026-${String(index + 1).padStart(2, '0')}`, balanceCents: 0,
      })),
    );
    expect(() => calculateAnnualInvestmentBalances('2026', undefined, [
      { kind: 'contribution', amountCents: 0, movementDate: '2026-03-01', status: 'reversed' },
    ])).toThrow(RangeError);
  });

  it('ignores legacy opening dates and rejects negative daily closes and unsafe sums', () => {
    const opening = { asOfDate: '2026-01-01', balanceCents: 100 };
    expect(() => calculateAnnualInvestmentBalances('2026', opening, [
      { kind: 'contribution', amountCents: 1, movementDate: '2026-02-30', status: 'completed' },
    ])).toThrow(RangeError);
    expect(calculateAnnualInvestmentBalances('2026', opening, [
      { kind: 'contribution', amountCents: 1, movementDate: '2026-01-01', status: 'reversed' },
    ])[0]?.balanceCents).toBe(0);
    expect(() => calculateAnnualInvestmentBalances('2026', opening, [
      { kind: 'withdrawal', amountCents: 101, movementDate: '2026-02-01', status: 'completed' },
      { kind: 'contribution', amountCents: 101, movementDate: '2026-03-01', status: 'completed' },
    ])).toThrow(RangeError);
    expect(() => calculateAnnualInvestmentBalances('2026', undefined, [
      { kind: 'contribution', amountCents: Number.MAX_SAFE_INTEGER, movementDate: '2026-02-01', status: 'completed' },
      { kind: 'contribution', amountCents: 1, movementDate: '2026-02-02', status: 'completed' },
    ])).toThrow(RangeError);
    expect(() => calculateAnnualInvestmentBalances('2026', opening, [
      { kind: 'valuation_adjustment', amountCents: 0, movementDate: '2026-02-01', status: 'reversed' },
    ])).toThrow(RangeError);
  });

  it('reads each movement date once regardless of the twelve output months', () => {
    let dateReads = 0;
    const movements: InvestmentMovement[] = Array.from({ length: 120 }, (_, index) => ({
      kind: 'contribution', amountCents: 1, status: 'completed',
      get movementDate() {
        dateReads += 1;
        return `2026-${String((index % 12) + 1).padStart(2, '0')}-01`;
      },
    }));
    expect(calculateAnnualInvestmentBalances('2026',
      { asOfDate: '2025-12-31', balanceCents: 0 }, movements,
    )[11]?.balanceCents).toBe(120);
    expect(dateReads).toBe(movements.length);
  });
});

const emptyMonth = {
  totalIncomeCents: 0, totalExpenseCents: 0, resultCents: 0,
  foodExpenseCents: 0, nonFoodExpenseCents: 0, pixOutflowCents: 0,
  forecast: {
    planned: { totalIncomeCents: 0, totalExpenseCents: 0 },
    pending: { totalIncomeCents: 0, totalExpenseCents: 0 },
    remaining: { totalIncomeCents: 0, totalExpenseCents: 0 },
    projected: { totalIncomeCents: 0, totalExpenseCents: 0, resultCents: 0 },
  },
};
const closingBalances = {
  vaultBalanceCents: 300,
  loanOutstandingPrincipalCents: 500,
  investmentBalanceCents: 800,
};

describe('calculateDashboardAnnual', () => {
  it('sums twelve monthly flows and uses December closing balances', () => {
    const months = Array.from({ length: 12 }, (_, index) => ({
      competence: `2026-${String(index + 1).padStart(2, '0')}`,
      ...emptyMonth,
      ...(index === 0 ? {
        totalIncomeCents: 1000, totalExpenseCents: 400, resultCents: 600,
        foodExpenseCents: 100, nonFoodExpenseCents: 300, pixOutflowCents: 50,
        forecast: {
          planned: { totalIncomeCents: 200, totalExpenseCents: 100 },
          pending: { totalIncomeCents: 50, totalExpenseCents: 25 },
          remaining: { totalIncomeCents: 250, totalExpenseCents: 125 },
          projected: { totalIncomeCents: 1250, totalExpenseCents: 525, resultCents: 725 },
        },
      } : {}),
      ...(index === 11 ? {
        totalIncomeCents: 700, totalExpenseCents: 900, resultCents: -200,
        foodExpenseCents: 200, nonFoodExpenseCents: 700, pixOutflowCents: 100,
        forecast: {
          planned: { totalIncomeCents: 0, totalExpenseCents: 300 },
          pending: { totalIncomeCents: 100, totalExpenseCents: 50 },
          remaining: { totalIncomeCents: 100, totalExpenseCents: 350 },
          projected: { totalIncomeCents: 800, totalExpenseCents: 1250, resultCents: -450 },
        },
      } : {}),
    }));
    const result = calculateDashboardAnnual('2026', months, closingBalances);
    expect(result.months).toHaveLength(12);
    expect(result.months[0]?.competence).toBe('2026-01');
    expect(result.months[11]?.competence).toBe('2026-12');
    expect(result.flows).toEqual({
      totalIncomeCents: 1700, totalExpenseCents: 1300, resultCents: 400,
      foodExpenseCents: 300, nonFoodExpenseCents: 1000, pixOutflowCents: 150,
    });
    expect(result.months[0]?.forecast).toEqual(months[0]?.forecast);
    expect(result.forecast).toEqual({
      planned: { totalIncomeCents: 200, totalExpenseCents: 400 },
      pending: { totalIncomeCents: 150, totalExpenseCents: 75 },
      remaining: { totalIncomeCents: 350, totalExpenseCents: 475 },
      projected: { totalIncomeCents: 2050, totalExpenseCents: 1775, resultCents: 275 },
    });
    expect(result.yearEndBalances).toEqual({
      vaultBalanceCents: 300, loanOutstandingPrincipalCents: 500,
      investmentBalanceCents: 800,
    });
  });

  it('preserves an unconfigured investment balance and rejects unsafe totals', () => {
    const months = Array.from({ length: 12 }, (_, index) => ({
      competence: `2026-${String(index + 1).padStart(2, '0')}`,
      ...emptyMonth,
    }));
    expect(calculateDashboardAnnual('2026', months, {
      vaultBalanceCents: 0,
      loanOutstandingPrincipalCents: 0,
      investmentBalanceCents: null,
    }).yearEndBalances.investmentBalanceCents).toBeNull();
    expect(() => calculateDashboardAnnual('2026', [
      { ...months[0]!, totalIncomeCents: Number.MAX_SAFE_INTEGER },
      { ...months[1]!, totalIncomeCents: 1 },
      ...months.slice(2),
    ], closingBalances)).toThrow(RangeError);
    expect(() => calculateDashboardAnnual('2026', months.slice(1), closingBalances)).toThrow(RangeError);
    expect(() => calculateDashboardAnnual('2027', months, closingBalances)).toThrow(RangeError);
  });

  it('rejects invalid explicit year-end balances', () => {
    const months = Array.from({ length: 12 }, (_, index) => ({
      competence: `2026-${String(index + 1).padStart(2, '0')}`,
      ...emptyMonth,
    }));
    expect(() => calculateDashboardAnnual('2026', months, {
      vaultBalanceCents: 0,
      loanOutstandingPrincipalCents: -1,
      investmentBalanceCents: null,
    })).toThrow(RangeError);
  });

  it('rejects inconsistent monthly forecast and annual bucket overflow', () => {
    const months = Array.from({ length: 12 }, (_, index) => ({
      competence: `2026-${String(index + 1).padStart(2, '0')}`,
      ...emptyMonth,
    }));
    expect(() => calculateDashboardAnnual('2026', [
      { ...months[0]!, forecast: { ...emptyMonth.forecast, remaining: { totalIncomeCents: 1, totalExpenseCents: 0 } } },
      ...months.slice(1),
    ], closingBalances)).toThrow(RangeError);
    const largeForecast = {
      planned: { totalIncomeCents: Number.MAX_SAFE_INTEGER, totalExpenseCents: 0 },
      pending: { totalIncomeCents: 0, totalExpenseCents: 0 },
      remaining: { totalIncomeCents: Number.MAX_SAFE_INTEGER, totalExpenseCents: 0 },
      projected: { totalIncomeCents: Number.MAX_SAFE_INTEGER, totalExpenseCents: 0, resultCents: Number.MAX_SAFE_INTEGER },
    };
    expect(() => calculateDashboardAnnual('2026', [
      { ...months[0]!, forecast: largeForecast },
      { ...months[1]!, forecast: {
        ...emptyMonth.forecast,
        planned: { totalIncomeCents: 1, totalExpenseCents: 0 },
        remaining: { totalIncomeCents: 1, totalExpenseCents: 0 },
        projected: { totalIncomeCents: 1, totalExpenseCents: 0, resultCents: 1 },
      } },
      ...months.slice(2),
    ], closingBalances)).toThrow(RangeError);
  });
});
