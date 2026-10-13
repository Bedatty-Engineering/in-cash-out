'use client';

import type { DashboardAnnualResponse } from '@in-cash-out/contracts/dashboard';
import { ForecastComparison } from './dashboard-forecast';
import { useLanguage } from './language-provider';

export interface AnnualFilters {
  readonly responsibleParty: string;
  readonly accountId: string;
  readonly categoryId: string;
}

interface ReferenceResource { readonly id: string; readonly name: string }

interface AnnualDashboardViewProps {
  readonly data: DashboardAnnualResponse | null;
  readonly year: string;
  readonly filters: AnnualFilters;
  readonly accounts: readonly ReferenceResource[];
  readonly categories: readonly ReferenceResource[];
  readonly onYearChange: (year: string) => void;
  readonly onFilterChange: (filters: AnnualFilters) => void;
}

function money(cents: number, language: 'en' | 'pt-BR'): string {
  return new Intl.NumberFormat(language === 'pt-BR' ? 'pt-BR' : 'en-BR', { style: 'currency', currency: 'BRL' }).format(cents / 100);
}

export function AnnualDashboardView({ data, year, filters, accounts, categories, onYearChange, onFilterChange }: AnnualDashboardViewProps) {
  const { language, t } = useLanguage();
  const locale = language === 'pt-BR' ? 'pt-BR' : 'en-US';
  const filtered = Object.values(filters).some(Boolean);

  function setFilter(key: keyof AnnualFilters, value: string) {
    onFilterChange({ ...filters, [key]: value });
  }

  return <section className="dashboard-content annual-dashboard">
    <div className="dashboard-view-heading"><div><h2>{t('Annual overview')}</h2><p>{t('Realized monthly flows and year-end household balances.')}</p></div></div>
    <div className="annual-filters">
      <label>{t('Year')}<input aria-label={t('Year')} min="1000" max="9999" onChange={(event) => onYearChange(event.currentTarget.value)} type="number" value={year} /></label>
      <label>{t('Responsible party')}<select aria-label={t('Responsible party filter')} onChange={(event) => setFilter('responsibleParty', event.currentTarget.value)} value={filters.responsibleParty}><option value="">{t('All responsible parties')}</option><option value="he">{t('He')}</option><option value="she">{t('She')}</option><option value="shared">{t('Shared')}</option></select></label>
      <label>{t('Account')}<select aria-label={t('Account filter')} onChange={(event) => setFilter('accountId', event.currentTarget.value)} value={filters.accountId}><option value="">{t('All accounts')}</option>{accounts.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label>
      <label>{t('Category')}<select aria-label={t('Category filter')} onChange={(event) => setFilter('categoryId', event.currentTarget.value)} value={filters.categoryId}><option value="">{t('All categories')}</option>{categories.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label>
    </div>
    {data === null ? <p className="form-error" role="alert">{t('Enter a valid four-digit year.')}</p> : <AnnualDashboardResults data={data} filters={filters} language={language} locale={locale} filtered={filtered} />}
  </section>;
}

function AnnualDashboardResults({ data, filters, language, locale, filtered }: { readonly data: DashboardAnnualResponse; readonly filters: AnnualFilters; readonly language: 'en' | 'pt-BR'; readonly locale: string; readonly filtered: boolean }) {
  const { t } = useLanguage();
  const maxFlow = Math.max(1, ...data.months.flatMap((month) => [month.totalIncomeCents, month.totalExpenseCents]));
  const noActivity = data.months.every((month) => month.totalIncomeCents === 0 && month.totalExpenseCents === 0 && month.pixOutflowCents === 0);
  return <>
    <section className="annual-flow-summary" aria-label={t('Annual realized flows')}>
      <h2>{t('Annual realized flows')}</h2>
      <dl><div><dt>{t('Total income')}</dt><dd>{money(data.flows.totalIncomeCents, language)}</dd></div><div><dt>{t('Total expenses')}</dt><dd>{money(data.flows.totalExpenseCents, language)}</dd></div><div><dt>{t('Result')}</dt><dd>{money(data.flows.resultCents, language)}</dd></div><div><dt>{t('Food')}</dt><dd>{money(data.flows.foodExpenseCents, language)}</dd></div><div><dt>{t('Pix outflows')}</dt><dd>{money(data.flows.pixOutflowCents, language)}</dd></div></dl>
      <p className="muted-copy">{t('Food is included in expenses. Pix is a separate cross-cutting indicator and is not added to expenses.')}</p>
    </section>
    <ForecastComparison title="Annual forecast" realized={data.flows} forecast={data.forecast} />
    <section className="annual-trend" aria-label={t('Monthly income and expenses')}>
      <h2>{t('Monthly income and expenses')}</h2>
      {noActivity ? <p className="dashboard-chart-empty">{t('No realized activity for this year.')}</p> : null}
      <div className="annual-chart" aria-hidden="true">{data.months.map((month) => <div className="annual-chart-month" key={month.competence}><div className="annual-chart-bars"><span className="annual-bar-income" style={{ height: `${(month.totalIncomeCents / maxFlow) * 100}%` }} /><span className="annual-bar-expense" style={{ height: `${(month.totalExpenseCents / maxFlow) * 100}%` }} /></div><small>{month.competence.slice(5)}</small></div>)}</div>
      <p className="dashboard-footnote">{t('Income')} · {t('Expenses')}. {t('Exact values and result appear in the table below.')}</p>
    </section>
    <section className="annual-months" aria-label={t('Monthly values')}><h2>{t('Monthly values')}</h2><div className="annual-table-wrap"><table><thead><tr><th scope="col">{t('Month')}</th><th scope="col">{t('Income')}</th><th scope="col">{t('Expenses')}</th><th scope="col">{t('Result')}</th><th scope="col">{t('Planned')}</th><th scope="col">{t('Pending')}</th><th scope="col">{t('Projected result')}</th><th scope="col">{t('Food')}</th><th scope="col">{t('Pix outflows')}</th><th scope="col">{t('Transactions')}</th></tr></thead><tbody>{data.months.map((month) => {
        const label = new Intl.DateTimeFormat(locale, { month: 'long', year: 'numeric', timeZone: 'UTC' }).format(new Date(`${month.competence}-01T00:00:00.000Z`));
        const query = new URLSearchParams({ competence: month.competence, status: 'paid' });
        if (filters.responsibleParty) query.set('responsibleParty', filters.responsibleParty);
        if (filters.accountId) query.set('accountId', filters.accountId);
        if (filters.categoryId) query.set('categoryId', filters.categoryId);
        return <tr key={month.competence}><th scope="row">{label}</th><td>{money(month.totalIncomeCents, language)}</td><td>{money(month.totalExpenseCents, language)}</td><td>{money(month.resultCents, language)}</td><td className="annual-forecast-cell"><span>{t('Income')} {money(month.forecast.planned.totalIncomeCents, language)}</span><span>{t('Expenses')} {money(month.forecast.planned.totalExpenseCents, language)}</span></td><td className="annual-forecast-cell"><span>{t('Income')} {money(month.forecast.pending.totalIncomeCents, language)}</span><span>{t('Expenses')} {money(month.forecast.pending.totalExpenseCents, language)}</span></td><td>{money(month.forecast.projected.resultCents, language)}</td><td>{money(month.foodExpenseCents, language)}</td><td>{money(month.pixOutflowCents, language)}</td><td><a href={`/transactions?${query.toString()}`}>{t('View transactions for')} {label}</a></td></tr>;
      })}</tbody></table></div></section>
    <InvestmentStockChart points={data.investmentBalanceByCompetence} language={language} locale={locale} />
    <section className="dashboard-section annual-balances"><h2>{t('Consolidated household balances')}</h2>{filtered ? <p>{t('Unaffected by flow filters')}</p> : <p>{t('Year-end balances for the whole household')}</p>}<dl><div><dt>{t('Vault balance')}</dt><dd>{money(data.yearEndBalances.vaultBalanceCents, language)}</dd></div><div><dt>{t('Loans receivable')}</dt><dd>{money(data.yearEndBalances.loanOutstandingPrincipalCents, language)}</dd></div><div><dt>{t('Investments')}</dt><dd>{data.investmentAvailability === 'unconfigured' || data.yearEndBalances.investmentBalanceCents === null ? t('Not configured') : money(data.yearEndBalances.investmentBalanceCents, language)}</dd></div></dl></section>
  </>;
}

function InvestmentStockChart({ points, language, locale }: {
  readonly points: DashboardAnnualResponse['investmentBalanceByCompetence'];
  readonly language: 'en' | 'pt-BR';
  readonly locale: string;
}) {
  const { t } = useLanguage();
  const firstAvailable = points.findIndex((point) => point.balanceCents !== null);
  const maxBalance = Math.max(0, ...points.map((point) => point.balanceCents ?? 0));
  const monthName = (competence: string, width: 'short' | 'long') => new Intl.DateTimeFormat(locale, { month: width, year: width === 'long' ? 'numeric' : undefined, timeZone: 'UTC' }).format(new Date(`${competence}-01T00:00:00.000Z`));
  return <section className="investment-stock" aria-labelledby="investment-stock-title">
    <div className="investment-stock-heading"><h2 id="investment-stock-title">{t('Investments balance by month end')}</h2><p>{t('Consolidated household balance at each month end. Unaffected by flow filters.')}</p></div>
    <div className="investment-stock-scale"><strong>{t('Period-end balance (BRL)')}</strong>{firstAvailable === -1 ? null : <span>{money(maxBalance, language)}</span>}</div>
    {firstAvailable === -1 ? <p className="investment-stock-empty">{t('Not configured')}</p> : <>
      {firstAvailable > 0 ? <p className="investment-stock-opening-note">{t('Opening active from this month end')}: {monthName(points[firstAvailable]!.competence, 'long')}</p> : null}
      <div className="investment-stock-plot" aria-hidden="true">
        {points.map((point, index) => <div className={`investment-stock-slot${index === firstAvailable && firstAvailable > 0 ? ' investment-stock-open' : ''}`} key={point.competence}>
          {point.balanceCents === null ? null : <span className="investment-stock-point" data-testid="investment-stock-point" style={{ bottom: `${10 + (maxBalance === 0 ? 0 : point.balanceCents / maxBalance) * 80}%` }} />}
          <span className="investment-stock-month">{monthName(point.competence, 'short')}</span>
        </div>)}
      </div>
    </>}
    {firstAvailable === -1 ? null : <div className="investment-stock-scale investment-stock-scale-low"><span>{money(0, language)}</span></div>}
    <table className="investment-stock-values"><caption>{t('Investments balance values')}</caption><thead><tr><th scope="col">{t('Month')}</th><th scope="col">{t('Investments balance')}</th></tr></thead><tbody>{points.map((point) => <tr key={point.competence}><th scope="row">{monthName(point.competence, 'long')}</th><td>{point.balanceCents === null ? t('Not configured') : money(point.balanceCents, language)}</td></tr>)}</tbody></table>
  </section>;
}
