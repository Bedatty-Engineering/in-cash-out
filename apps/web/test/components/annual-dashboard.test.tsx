import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';

import type { DashboardAnnualResponse } from '@in-cash-out/contracts/dashboard';
import { AnnualDashboardView } from '../../src/components/annual-dashboard.js';
import { LanguageProvider } from '../../src/components/language-provider.js';
import { translate } from '../../src/lib/language.js';

const months = Array.from({ length: 12 }, (_, index) => ({
  competence: `2026-${String(index + 1).padStart(2, '0')}`,
  totalIncomeCents: index === 0 ? 10000 : 0,
  totalExpenseCents: index === 0 ? 4000 : 0,
  resultCents: index === 0 ? 6000 : 0,
  foodExpenseCents: index === 0 ? 1000 : 0,
  nonFoodExpenseCents: index === 0 ? 3000 : 0,
  pixOutflowCents: index === 0 ? 500 : 0,
  vaultBalanceCents: 2000,
  loanOutstandingPrincipalCents: 3000,
  investmentBalanceCents: null,
  investmentAvailability: 'unconfigured' as const,
  forecast: index === 0 ? {
    planned: { totalIncomeCents: 2000, totalExpenseCents: 500 },
    pending: { totalIncomeCents: 1000, totalExpenseCents: 300 },
    remaining: { totalIncomeCents: 3000, totalExpenseCents: 800 },
    projected: { totalIncomeCents: 13000, totalExpenseCents: 4800, resultCents: 8200 },
  } : {
    planned: { totalIncomeCents: 0, totalExpenseCents: 0 },
    pending: { totalIncomeCents: 0, totalExpenseCents: 0 },
    remaining: { totalIncomeCents: 0, totalExpenseCents: 0 },
    projected: { totalIncomeCents: 0, totalExpenseCents: 0, resultCents: 0 },
  },
}));

const annual: DashboardAnnualResponse = {
  householdId: '10000000-0000-4000-8000-000000000001',
  year: '2026',
  filters: { responsibleParty: 'he', accountId: null, categoryId: null },
  balanceScope: 'consolidated_unfiltered',
  months,
  investmentBalanceByCompetence: Array.from({ length: 12 }, (_, index) => ({ competence: `2026-${String(index + 1).padStart(2, '0')}`, balanceCents: null })),
  flows: { totalIncomeCents: 10000, totalExpenseCents: 4000, resultCents: 6000, foodExpenseCents: 1000, nonFoodExpenseCents: 3000, pixOutflowCents: 500 },
  forecast: {
    planned: { totalIncomeCents: 2000, totalExpenseCents: 500 },
    pending: { totalIncomeCents: 1000, totalExpenseCents: 300 },
    remaining: { totalIncomeCents: 3000, totalExpenseCents: 800 },
    projected: { totalIncomeCents: 13000, totalExpenseCents: 4800, resultCents: 8200 },
  },
  yearEndBalances: { vaultBalanceCents: 2000, loanOutstandingPrincipalCents: 3000, investmentBalanceCents: null },
  investmentAvailability: 'unconfigured',
};

describe('annual dashboard view', () => {
  function renderAnnual(data: DashboardAnnualResponse, filters = { responsibleParty: '', accountId: '', categoryId: '' }, language: 'en' | 'pt-BR' = 'en') {
    return renderToStaticMarkup(<LanguageProvider initialLanguage={language}><AnnualDashboardView data={data} year="2026" filters={filters} accounts={[]} categories={[]} onYearChange={() => undefined} onFilterChange={() => undefined} /></LanguageProvider>);
  }

  it('keeps the monthly flow chart and gives an all-null stock series twelve unavailable values', () => {
    const markup = renderAnnual(annual);
    expect(markup).toContain('Monthly income and expenses');
    expect(markup).toContain('class="annual-chart"');
    expect(markup).toContain('Investments balance by month end');
    expect(markup).toContain('Period-end balance (BRL)');
    expect(markup).toContain('Investments balance values');
    expect(markup).not.toContain('data-testid="investment-stock-point"');
    expect(markup.match(/<td>Not configured<\/td>/g)).toHaveLength(12);
    expect(markup.match(/<section class="investment-stock"[\s\S]*?<\/section>/)?.[0]).not.toContain('R$0.00');
  });

  it('plots only available API values, marks the opening month, and retains exact cents including zero', () => {
    const values = [null, null, null, null, null, null, null, 0, 125, 125, 150, 175];
    const data = { ...annual, investmentBalanceByCompetence: annual.investmentBalanceByCompetence.map((point, index) => ({ ...point, balanceCents: values[index] ?? null })), investmentAvailability: 'available' as const, yearEndBalances: { ...annual.yearEndBalances, investmentBalanceCents: 175 } };
    const markup = renderAnnual(data);
    expect(markup.match(/data-testid="investment-stock-point"/g)).toHaveLength(5);
    expect(markup).toContain('Opening active from this month end');
    expect(markup).toContain('R$0.00');
    expect(markup).toContain('R$1.25');
    expect(markup).toContain('R$1.75');
    expect(markup.indexOf('Investments balance by month end')).toBeGreaterThan(markup.indexOf('Monthly values'));
    expect(markup.indexOf('Investments balance by month end')).toBeLessThan(markup.indexOf('Consolidated household balances'));
  });

  it('keeps stock values independent of flow filters and localizes the table in pt-BR', () => {
    const values = annual.investmentBalanceByCompetence.map((point) => ({ ...point, balanceCents: 1234 }));
    const data = { ...annual, investmentBalanceByCompetence: values, investmentAvailability: 'available' as const, yearEndBalances: { ...annual.yearEndBalances, investmentBalanceCents: 1234 } };
    const plain = renderAnnual(data);
    const filtered = renderAnnual(data, { responsibleParty: 'he', accountId: 'account-1', categoryId: 'category-1' });
    const stockSection = (markup: string) => markup.match(/<section class="investment-stock"[\s\S]*?<\/section>/)?.[0];
    expect(stockSection(filtered)).toBe(stockSection(plain));
    const portuguese = renderAnnual(data, undefined, 'pt-BR');
    expect(portuguese).toContain(translate('Investments balance by month end', 'pt-BR'));
    expect(portuguese).toContain(new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(12.34));
    expect(portuguese).toContain(new Intl.DateTimeFormat('pt-BR', { month: 'long', year: 'numeric', timeZone: 'UTC' }).format(new Date('2026-12-01T00:00:00Z')));
  });
  it('exposes all twelve months, filtered flows, consolidated balances, and matching drilldown links', () => {
    const markup = renderToStaticMarkup(<AnnualDashboardView data={annual} year="2026" filters={{ responsibleParty: 'he', accountId: '', categoryId: '' }} accounts={[]} categories={[]} onYearChange={() => undefined} onFilterChange={() => undefined} />);
    expect(markup).toContain('Annual overview');
    expect(markup).toContain('Monthly income and expenses');
    expect(markup).not.toContain('Monthly income, expenses, and result trend');
    expect(markup).toContain('January 2026');
    expect(markup).toContain('December 2026');
    expect(markup).toContain('Consolidated household balances');
    expect(markup).toContain('Unaffected by flow filters');
    expect(markup).toContain('Pix outflows');
    expect(markup).toContain('/transactions?competence=2026-01&amp;status=paid&amp;responsibleParty=he');
    expect(markup.match(/href="\/transactions\?/g)).toHaveLength(12);
  });

  it('shows an empty state when the year has no realized flows', () => {
    const empty = { ...annual, months: months.map((month) => ({ ...month, totalIncomeCents: 0, totalExpenseCents: 0, resultCents: 0, foodExpenseCents: 0, nonFoodExpenseCents: 0, pixOutflowCents: 0 })) };
    const markup = renderToStaticMarkup(<AnnualDashboardView data={empty} year="2026" filters={{ responsibleParty: '', accountId: '', categoryId: '' }} accounts={[]} categories={[]} onYearChange={() => undefined} onFilterChange={() => undefined} />);
    expect(markup).toContain('No realized activity for this year.');
  });

  it('translates annual controls into Brazilian Portuguese', () => {
    const markup = renderToStaticMarkup(<LanguageProvider initialLanguage="pt-BR"><AnnualDashboardView data={annual} year="2026" filters={{ responsibleParty: '', accountId: '', categoryId: '' }} accounts={[]} categories={[]} onYearChange={() => undefined} onFilterChange={() => undefined} /></LanguageProvider>);
    expect(markup).toContain(translate('Annual overview', 'pt-BR'));
    expect(markup).toContain(translate('Consolidated household balances', 'pt-BR'));
  });

  it('shows annual and monthly forecast status buckets without changing paid drilldowns', () => {
    const markup = renderToStaticMarkup(<AnnualDashboardView data={annual} year="2026" filters={{ responsibleParty: 'he', accountId: '', categoryId: '' }} accounts={[]} categories={[]} onYearChange={() => undefined} onFilterChange={() => undefined} />);
    expect(markup).toContain('Annual forecast');
    expect(markup).toContain('Planned');
    expect(markup).toContain('Pending');
    expect(markup).toContain('Remaining forecast');
    expect(markup).toContain('Projected income');
    expect(markup).toContain('Projected expenses');
    expect(markup).toContain('Projected result');
    expect(markup).toContain('R$130.00');
    expect(markup).toContain('R$48.00');
    expect(markup).toContain('R$82.00');
    expect(markup.match(/href="\/transactions\?/g)).toHaveLength(12);
  });
});
