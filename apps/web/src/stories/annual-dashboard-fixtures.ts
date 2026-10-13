import type { DashboardAnnualResponse } from '@in-cash-out/contracts/dashboard';

const year = '2026';
const months: DashboardAnnualResponse['months'] = Array.from({ length: 12 }, (_, index) => {
  const competence = `${year}-${String(index + 1).padStart(2, '0')}`;
  return {
    competence,
    totalIncomeCents: 0,
    totalExpenseCents: 0,
    resultCents: 0,
    foodExpenseCents: 0,
    nonFoodExpenseCents: 0,
    pixOutflowCents: 0,
    vaultBalanceCents: 0,
    loanOutstandingPrincipalCents: 0,
    investmentBalanceCents: null,
    investmentAvailability: 'unconfigured',
    forecast: {
      planned: { totalIncomeCents: 0, totalExpenseCents: 0 },
      pending: { totalIncomeCents: 0, totalExpenseCents: 0 },
      remaining: { totalIncomeCents: 0, totalExpenseCents: 0 },
      projected: { totalIncomeCents: 0, totalExpenseCents: 0, resultCents: 0 },
    },
  };
});

const base: DashboardAnnualResponse = {
  householdId: '00000000-0000-4000-8000-000000000001',
  year,
  filters: { responsibleParty: null, accountId: null, categoryId: null },
  balanceScope: 'consolidated_unfiltered',
  months,
  investmentBalanceByCompetence: months.map(({ competence }) => ({ competence, balanceCents: null })),
  flows: { totalIncomeCents: 0, totalExpenseCents: 0, resultCents: 0, foodExpenseCents: 0, nonFoodExpenseCents: 0, pixOutflowCents: 0 },
  forecast: {
    planned: { totalIncomeCents: 0, totalExpenseCents: 0 },
    pending: { totalIncomeCents: 0, totalExpenseCents: 0 },
    remaining: { totalIncomeCents: 0, totalExpenseCents: 0 },
    projected: { totalIncomeCents: 0, totalExpenseCents: 0, resultCents: 0 },
  },
  yearEndBalances: { vaultBalanceCents: 0, loanOutstandingPrincipalCents: 0, investmentBalanceCents: null },
  investmentAvailability: 'unconfigured',
};

function withBalances(values: readonly (number | null)[]): DashboardAnnualResponse {
  const finalBalance = values[11];
  return {
    ...base,
    investmentBalanceByCompetence: base.investmentBalanceByCompetence.map((point, index) => ({ ...point, balanceCents: values[index] ?? null })),
    yearEndBalances: { ...base.yearEndBalances, investmentBalanceCents: finalBalance ?? null },
    investmentAvailability: 'available',
  };
}

export const annualStoryCases = {
  all_unconfigured: { data: base, year },
  partial_year: { data: withBalances([null, null, null, null, null, null, null, 0, 12500, 12500, 15000, 17500]), year },
  all_year_configured: { data: withBalances([6000, 6000, 7200, 7200, 9200, 9200, 9200, 11000, 11000, 12800, 12800, 14500]), year },
  loading_only: { data: null, year },
} as const;
