import { z } from 'zod';

export const dashboardMonthlyQuerySchema = z.object({
  householdId: z.string().uuid(),
  competence: z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/),
}).strict();

const safeCents = z.number().int().safe();
const forecastTotalsSchema = z.object({
  totalIncomeCents: safeCents.nonnegative(),
  totalExpenseCents: safeCents.nonnegative(),
}).strict();
const forecastSchema = z.object({
  planned: forecastTotalsSchema,
  pending: forecastTotalsSchema,
  remaining: forecastTotalsSchema,
  projected: forecastTotalsSchema.extend({ resultCents: safeCents }).strict(),
}).strict().superRefine((value, context) => {
  for (const key of ['totalIncomeCents', 'totalExpenseCents'] as const) {
    const remaining = value.planned[key] + value.pending[key];
    if (!Number.isSafeInteger(remaining) || value.remaining[key] !== remaining) {
      context.addIssue({ code: z.ZodIssueCode.custom, path: ['remaining', key], message: 'Remaining forecast must equal planned plus pending' });
    }
  }
  if (value.projected.resultCents !== value.projected.totalIncomeCents - value.projected.totalExpenseCents) {
    context.addIssue({ code: z.ZodIssueCode.custom, path: ['projected', 'resultCents'], message: 'Projected result must equal income less expenses' });
  }
});

function forecastMatchesRealized(
  forecast: z.infer<typeof forecastSchema>,
  realized: { readonly totalIncomeCents: number; readonly totalExpenseCents: number },
): boolean {
  const income = realized.totalIncomeCents + forecast.remaining.totalIncomeCents;
  const expense = realized.totalExpenseCents + forecast.remaining.totalExpenseCents;
  return Number.isSafeInteger(income) && Number.isSafeInteger(expense) &&
    forecast.projected.totalIncomeCents === income && forecast.projected.totalExpenseCents === expense;
}

export const dashboardMonthlyResponseSchema = z.object({
  householdId: z.string().uuid(),
  competence: z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/),
  totalIncomeCents: safeCents.nonnegative(),
  totalExpenseCents: safeCents.nonnegative(),
  resultCents: safeCents,
  foodExpenseCents: safeCents.nonnegative(),
  nonFoodExpenseCents: safeCents.nonnegative(),
  vaultBalanceCents: safeCents,
  pixOutflowCents: safeCents.nonnegative(),
  loanOutstandingPrincipalCents: safeCents.nonnegative(),
  investmentBalanceCents: safeCents.nullable(),
  investmentAvailability: z.enum(['available', 'unconfigured']),
  forecast: forecastSchema,
}).strict().superRefine((value, context) => {
  if ((value.investmentAvailability === 'unconfigured') !== (value.investmentBalanceCents === null)) {
    context.addIssue({ code: z.ZodIssueCode.custom, path: ['investmentBalanceCents'], message: 'Investment availability must match its balance' });
  }
  if (!forecastMatchesRealized(value.forecast, value)) {
    context.addIssue({ code: z.ZodIssueCode.custom, path: ['forecast', 'projected'], message: 'Projected forecast must include realized flows' });
  }
});

export type DashboardMonthlyResponse = z.infer<typeof dashboardMonthlyResponseSchema>;

export const dashboardAnnualQuerySchema = z.object({
  householdId: z.string().uuid(),
  year: z.string().regex(/^[1-9]\d{3}$/),
  responsibleParty: z.enum(['he', 'she', 'shared']).optional(),
  accountId: z.string().uuid().optional(),
  categoryId: z.string().uuid().optional(),
}).strict();

const annualMonthSchema = z.object({
  competence: z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/),
  totalIncomeCents: safeCents.nonnegative(),
  totalExpenseCents: safeCents.nonnegative(),
  resultCents: safeCents,
  foodExpenseCents: safeCents.nonnegative(),
  nonFoodExpenseCents: safeCents.nonnegative(),
  pixOutflowCents: safeCents.nonnegative(),
  forecast: forecastSchema,
}).strict().superRefine((value, context) => {
  if (value.totalExpenseCents !== value.foodExpenseCents + value.nonFoodExpenseCents ||
    value.resultCents !== value.totalIncomeCents - value.totalExpenseCents) {
    context.addIssue({ code: z.ZodIssueCode.custom, path: ['totalExpenseCents'], message: 'Annual month flow totals are inconsistent' });
  }
  if (!forecastMatchesRealized(value.forecast, value)) {
    context.addIssue({ code: z.ZodIssueCode.custom, path: ['forecast', 'projected'], message: 'Projected forecast must include realized flows' });
  }
});

const investmentBalancePointSchema = z.object({
  competence: z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/),
  balanceCents: safeCents.nonnegative().nullable(),
}).strict();

export const dashboardAnnualResponseSchema = z.object({
  householdId: z.string().uuid(),
  year: z.string().regex(/^[1-9]\d{3}$/),
  filters: z.object({
    responsibleParty: z.enum(['he', 'she', 'shared']).nullable(),
    accountId: z.string().uuid().nullable(),
    categoryId: z.string().uuid().nullable(),
  }).strict(),
  balanceScope: z.literal('consolidated_unfiltered'),
  months: z.array(annualMonthSchema).length(12),
  investmentBalanceByCompetence: z.array(investmentBalancePointSchema).length(12),
  flows: z.object({
    totalIncomeCents: safeCents.nonnegative(),
    totalExpenseCents: safeCents.nonnegative(),
    resultCents: safeCents,
    foodExpenseCents: safeCents.nonnegative(),
    nonFoodExpenseCents: safeCents.nonnegative(),
    pixOutflowCents: safeCents.nonnegative(),
  }).strict(),
  forecast: forecastSchema,
  yearEndBalances: z.object({
    vaultBalanceCents: safeCents,
    loanOutstandingPrincipalCents: safeCents.nonnegative(),
    investmentBalanceCents: safeCents.nullable(),
  }).strict(),
  investmentAvailability: z.enum(['available', 'unconfigured']),
}).strict().superRefine((value, context) => {
  if (!forecastMatchesRealized(value.forecast, value.flows)) {
    context.addIssue({ code: z.ZodIssueCode.custom, path: ['forecast', 'projected'], message: 'Projected forecast must include realized flows' });
  }
  let configured = false;
  for (const [index, point] of value.investmentBalanceByCompetence.entries()) {
    const competence = `${value.year}-${String(index + 1).padStart(2, '0')}`;
    if (point.competence !== competence) {
      context.addIssue({ code: z.ZodIssueCode.custom, path: ['investmentBalanceByCompetence', index, 'competence'], message: 'Investment balance points must cover the requested year in order' });
    }
    if (point.balanceCents !== null) configured = true;
    else if (configured) {
      context.addIssue({ code: z.ZodIssueCode.custom, path: ['investmentBalanceByCompetence', index, 'balanceCents'], message: 'Investment balance cannot become unconfigured after the snapshot' });
    }
  }
  const yearEndBalance = value.investmentBalanceByCompetence[11]?.balanceCents;
  if (value.yearEndBalances.investmentBalanceCents !== yearEndBalance ||
    (value.investmentAvailability === 'available') !== (yearEndBalance !== null)) {
    context.addIssue({ code: z.ZodIssueCode.custom, path: ['yearEndBalances', 'investmentBalanceCents'], message: 'Year-end investment balance and availability must match December' });
  }
});

export type DashboardAnnualResponse = z.infer<typeof dashboardAnnualResponseSchema>;
