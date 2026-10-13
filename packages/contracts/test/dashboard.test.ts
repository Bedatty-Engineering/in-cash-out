import { describe, expect, it } from 'vitest';

import {
  dashboardAnnualResponseSchema,
  dashboardMonthlyResponseSchema,
} from '../src/dashboard.js';

const householdId = '10000000-0000-4000-8000-000000000001';
const forecast = {
  planned: { totalIncomeCents: 200, totalExpenseCents: 100 },
  pending: { totalIncomeCents: 50, totalExpenseCents: 25 },
  remaining: { totalIncomeCents: 250, totalExpenseCents: 125 },
  projected: { totalIncomeCents: 1250, totalExpenseCents: 525, resultCents: 725 },
};
const monthlyFlows = {
  totalIncomeCents: 1000,
  totalExpenseCents: 400,
  resultCents: 600,
  foodExpenseCents: 100,
  nonFoodExpenseCents: 300,
  pixOutflowCents: 50,
};
const monthlyResponse = {
  householdId,
  competence: '2026-01',
  ...monthlyFlows,
  forecast,
  vaultBalanceCents: 300,
  loanOutstandingPrincipalCents: 500,
  investmentBalanceCents: null,
  investmentAvailability: 'unconfigured',
};
const annualResponse = {
  householdId,
  year: '2026',
  filters: { responsibleParty: null, accountId: null, categoryId: null },
  balanceScope: 'consolidated_unfiltered',
  months: Array.from({ length: 12 }, (_, index) => ({
    competence: `2026-${String(index + 1).padStart(2, '0')}`,
    ...(index === 0 ? monthlyFlows : {
      totalIncomeCents: 0, totalExpenseCents: 0, resultCents: 0,
      foodExpenseCents: 0, nonFoodExpenseCents: 0, pixOutflowCents: 0,
    }),
    forecast: index === 0 ? forecast : {
      planned: { totalIncomeCents: 0, totalExpenseCents: 0 },
      pending: { totalIncomeCents: 0, totalExpenseCents: 0 },
      remaining: { totalIncomeCents: 0, totalExpenseCents: 0 },
      projected: { totalIncomeCents: 0, totalExpenseCents: 0, resultCents: 0 },
    },
  })),
  flows: monthlyFlows,
  forecast,
  yearEndBalances: {
    vaultBalanceCents: 300,
    loanOutstandingPrincipalCents: 500,
    investmentBalanceCents: null,
  },
  investmentBalanceByCompetence: Array.from({ length: 12 }, (_, index) => ({
    competence: `2026-${String(index + 1).padStart(2, '0')}`,
    balanceCents: null,
  })),
  investmentAvailability: 'unconfigured',
};

describe('dashboard forecast contracts', () => {
  it('accepts monthly and annual forecast summaries with safe integer cents', () => {
    expect(dashboardMonthlyResponseSchema.safeParse(monthlyResponse).success).toBe(true);
    expect(dashboardAnnualResponseSchema.safeParse(annualResponse).success).toBe(true);
  });

  it('requires forecast on monthly, annual, and each annual month', () => {
    const { forecast: _monthlyForecast, ...withoutMonthlyForecast } = monthlyResponse;
    const { forecast: _annualForecast, ...withoutAnnualForecast } = annualResponse;
    const { forecast: _monthForecast, ...withoutMonthForecast } = annualResponse.months[0]!;
    expect(dashboardMonthlyResponseSchema.safeParse(withoutMonthlyForecast).success).toBe(false);
    expect(dashboardAnnualResponseSchema.safeParse(withoutAnnualForecast).success).toBe(false);
    expect(dashboardAnnualResponseSchema.safeParse({
      ...annualResponse, months: [withoutMonthForecast, ...annualResponse.months.slice(1)],
    }).success).toBe(false);
  });

  it('rejects unsafe, negative, extra, and inconsistent forecast cents', () => {
    for (const invalidForecast of [
      { ...forecast, planned: { totalIncomeCents: Number.MAX_SAFE_INTEGER + 1, totalExpenseCents: 100 } },
      { ...forecast, pending: { totalIncomeCents: -1, totalExpenseCents: 25 } },
      { ...forecast, remaining: { totalIncomeCents: 251, totalExpenseCents: 125 } },
      { ...forecast, projected: { ...forecast.projected, resultCents: 726 } },
      { ...forecast, overdue: { totalIncomeCents: 0, totalExpenseCents: 0 } },
    ]) {
      expect(dashboardMonthlyResponseSchema.safeParse({ ...monthlyResponse, forecast: invalidForecast }).success).toBe(false);
      expect(dashboardAnnualResponseSchema.safeParse({ ...annualResponse, forecast: invalidForecast }).success).toBe(false);
    }
  });
});

describe('annual investment balance contract', () => {
  it('accepts twelve ordered period-end balances separately from monthly flows', () => {
    const investmentBalanceByCompetence = annualResponse.investmentBalanceByCompetence.map((point, index) => ({
      ...point, balanceCents: index < 7 ? null : 100 + index,
    }));
    expect(dashboardAnnualResponseSchema.safeParse({
      ...annualResponse,
      investmentBalanceByCompetence,
      yearEndBalances: { ...annualResponse.yearEndBalances, investmentBalanceCents: 111 },
      investmentAvailability: 'available',
    }).success).toBe(true);
  });

  it('rejects missing, unsafe, negative, misordered, and inconsistent investment stock points', () => {
    const base = annualResponse.investmentBalanceByCompetence;
    for (const points of [
      base.slice(1),
      base.map((point, index) => index === 0 ? { ...point, balanceCents: -1 } : point),
      base.map((point, index) => index === 0 ? { ...point, balanceCents: Number.MAX_SAFE_INTEGER + 1 } : point),
      base.map((point, index) => index === 0 ? { ...point, competence: '2025-01' } : point),
    ]) {
      expect(dashboardAnnualResponseSchema.safeParse({ ...annualResponse, investmentBalanceByCompetence: points }).success).toBe(false);
    }
    expect(dashboardAnnualResponseSchema.safeParse({
      ...annualResponse,
      investmentBalanceByCompetence: base,
      yearEndBalances: { ...annualResponse.yearEndBalances, investmentBalanceCents: 1 },
      investmentAvailability: 'available',
    }).success).toBe(false);
  });
});
