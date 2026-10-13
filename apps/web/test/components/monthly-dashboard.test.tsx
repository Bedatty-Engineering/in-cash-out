import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';

import { MonthlyDashboardView } from '../../src/components/monthly-dashboard.js';
import { LanguageProvider } from '../../src/components/language-provider.js';
import type { DashboardMonthlyResponse } from '@in-cash-out/contracts/dashboard';

const summary: DashboardMonthlyResponse = {
  householdId: '10000000-0000-4000-8000-000000000001',
  competence: '2026-09',
  totalIncomeCents: 640_000,
  totalExpenseCents: 285_000,
  resultCents: 355_000,
  foodExpenseCents: 42_500,
  nonFoodExpenseCents: 242_500,
  vaultBalanceCents: 75_000,
  pixOutflowCents: 18_000,
  loanOutstandingPrincipalCents: 6_000,
  investmentBalanceCents: null,
  investmentAvailability: 'unconfigured',
  forecast: {
    planned: { totalIncomeCents: 100_000, totalExpenseCents: 20_000 },
    pending: { totalIncomeCents: 30_000, totalExpenseCents: 15_000 },
    remaining: { totalIncomeCents: 130_000, totalExpenseCents: 35_000 },
    projected: { totalIncomeCents: 770_000, totalExpenseCents: 320_000, resultCents: 450_000 },
  },
};

describe('monthly dashboard view', () => {
  it('shows the approved monthly indicators while keeping Food inside expenses', () => {
    const markup = renderToStaticMarkup(<MonthlyDashboardView competence="2026-09" data={summary} onCompetenceChange={() => undefined} />);

    expect(markup).toContain('Monthly overview');
    expect(markup).not.toContain('/monthly-close');
    expect(markup).toContain('Total income');
    expect(markup).toContain('Total expenses');
    expect(markup).toContain('Result');
    expect(markup).toContain('Food');
    expect(markup).toContain('Included in total expenses');
    expect(markup).toContain('Pix outflows');
    expect(markup).toContain('Loans receivable');
    expect(markup).toContain('Vault balance');
    expect(markup).toContain('Not configured');
    expect(markup).toContain('Income and expenses');
    expect(markup).toContain('Expense mix');
    expect(markup).toContain('Non-Food expenses');
    expect(markup).toContain('Result for September 2026');
    expect(markup).toContain('class="dashboard-column-chart"');
    expect(markup).toContain('class="dashboard-pie-chart"');
    expect(markup).toContain('conic-gradient');
    expect(markup).toContain('R$2,425.00');
  });

  it('brings account balances and the family food budget into the dashboard snapshot', () => {
    const markup = renderToStaticMarkup(<MonthlyDashboardView competence="2026-09" data={summary} onCompetenceChange={() => undefined} snapshot={{
      accounts: [{ id: 'account-1', name: 'Itaú', active: true, deleted: false, balanceClass: 'asset', balanceCents: 125_000 }],
      food: { limitCents: 100_000, paidConsumptionCents: 22_500, rollsOver: false },
    }} />);

    expect(markup).toContain('Household snapshot');
    expect(markup).toContain('Itaú');
    expect(markup).toContain('R$1,250.00');
    expect(markup).toContain('Food budget');
    expect(markup).toContain('R$1,000.00');
    expect(markup).toContain('R$225.00');
    expect(markup).not.toContain('Review monthly close');
  });

  it('keeps the chart accessible through a text summary when expenses are zero', () => {
    const zeroExpenseSummary = { ...summary, totalExpenseCents: 0, foodExpenseCents: 0, nonFoodExpenseCents: 0, resultCents: 640_000 };
    const markup = renderToStaticMarkup(<MonthlyDashboardView competence="2026-09" data={zeroExpenseSummary} onCompetenceChange={() => undefined} />);

    expect(markup).toContain('No expenses recorded for this period.');
    expect(markup).toContain('Food:');
    expect(markup).toContain('Non-Food expenses:');
    expect(markup).not.toContain('conic-gradient');
  });

  it('offers an accessible accounting month selector', () => {
    const markup = renderToStaticMarkup(<MonthlyDashboardView competence="2026-09" data={summary} onCompetenceChange={() => undefined} />);
    expect(markup).toContain('aria-label="Accounting period"');
    expect(markup).toContain('type="month"');
    expect(markup).toContain('value="2026-09"');
  });

  it('renders the dashboard in Brazilian Portuguese when that locale is selected', () => {
    const markup = renderToStaticMarkup(
      <LanguageProvider initialLanguage="pt-BR">
        <MonthlyDashboardView competence="2026-09" data={summary} onCompetenceChange={() => undefined} />
      </LanguageProvider>,
    );

    expect(markup).toContain('Visão mensal');
    expect(markup).toContain('Receita total');
    expect(markup).toContain('Despesas totais');
    expect(markup).toContain('Composição das despesas');
    expect(markup).toContain('setembro de 2026');
  });

  it('shows separate planned and pending forecasts beside realized and projected totals', () => {
    const markup = renderToStaticMarkup(<MonthlyDashboardView competence="2026-09" data={summary} onCompetenceChange={() => undefined} />);
    expect(markup).toContain('Realized vs projected');
    expect(markup).toContain('Planned');
    expect(markup).toContain('Pending');
    expect(markup).toContain('Remaining forecast');
    expect(markup).toContain('Projected income');
    expect(markup).toContain('Projected expenses');
    expect(markup).toContain('Projected result');
    expect(markup).toContain('R$7,700.00');
    expect(markup).toContain('R$3,200.00');
    expect(markup).toContain('R$4,500.00');
  });

  it('labels an empty forecast and translates the forecast summary', () => {
    const empty = { ...summary, forecast: {
      planned: { totalIncomeCents: 0, totalExpenseCents: 0 },
      pending: { totalIncomeCents: 0, totalExpenseCents: 0 },
      remaining: { totalIncomeCents: 0, totalExpenseCents: 0 },
      projected: { totalIncomeCents: 640_000, totalExpenseCents: 285_000, resultCents: 355_000 },
    } };
    const markup = renderToStaticMarkup(<LanguageProvider initialLanguage="pt-BR"><MonthlyDashboardView competence="2026-09" data={empty} onCompetenceChange={() => undefined} /></LanguageProvider>);
    expect(markup).toContain('Realizado versus projetado');
    expect(markup).toContain('Nenhum item previsto ou pendente nesta competência.');
    expect(markup).toContain('Resultado projetado');
  });
});
