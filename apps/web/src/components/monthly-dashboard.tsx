'use client';

import type { DashboardMonthlyResponse } from '@in-cash-out/contracts/dashboard';
import type { MonthlyClosePreviewResponse } from '@in-cash-out/contracts/monthly-close';
import { ForecastComparison } from './dashboard-forecast';
import { useLanguage } from './language-provider';
import { LoadingIndicator } from './loading-indicator';

export type DashboardHouseholdSnapshot = Pick<MonthlyClosePreviewResponse, 'accounts' | 'food'>;

interface MonthlyDashboardViewProps {
  readonly competence: string;
  readonly data: DashboardMonthlyResponse;
  readonly onCompetenceChange: (competence: string) => void;
  readonly snapshot?: DashboardHouseholdSnapshot | null;
  readonly snapshotLoading?: boolean;
  readonly snapshotError?: boolean;
}

function formatMoney(amountCents: number, language: 'en' | 'pt-BR'): string {
  return new Intl.NumberFormat(language === 'pt-BR' ? 'pt-BR' : 'en-BR', { currency: 'BRL', style: 'currency' }).format(amountCents / 100);
}

function formatCompetence(competence: string, language: 'en' | 'pt-BR'): string {
  return new Intl.DateTimeFormat(language === 'pt-BR' ? 'pt-BR' : 'en-US', { month: 'long', year: 'numeric', timeZone: 'UTC' })
    .format(new Date(`${competence}-01T00:00:00.000Z`));
}

export function MonthlyDashboardView({ competence, data, onCompetenceChange, snapshot = null, snapshotLoading = false, snapshotError = false }: MonthlyDashboardViewProps) {
  const { language, t } = useLanguage();
  const periodLabel = formatCompetence(competence, language);
  const flowScaleCents = Math.max(data.totalIncomeCents, data.totalExpenseCents, 1);
  const incomeHeight = `${(data.totalIncomeCents / flowScaleCents) * 100}%`;
  const expenseHeight = `${(data.totalExpenseCents / flowScaleCents) * 100}%`;
  const nonFoodExpenseCents = data.nonFoodExpenseCents;
  const foodSliceDegrees = data.totalExpenseCents === 0
    ? 0
    : (data.foodExpenseCents / data.totalExpenseCents) * 360;
  const pieBackground = `conic-gradient(var(--cyan) 0deg ${foodSliceDegrees}deg, #168cc2 ${foodSliceDegrees}deg 360deg)`;

  return (
    <section className="dashboard-content">
      <div className="dashboard-view-heading">
        <h2>{t('Monthly overview')}</h2>
        <div className="dashboard-view-actions">
          <label className="dashboard-period">
          <span>{t('Accounting period')}</span>
          <input aria-label={t('Accounting period')} max="9999-12" min="0001-01" onChange={(event) => onCompetenceChange(event.currentTarget.value)} type="month" value={competence} />
          </label>
        </div>
      </div>

      <section aria-label={`${periodLabel} ${t('realized activity')}`} className="dashboard-ledger">
        <article className="dashboard-result">
          <div>
            <p className="dashboard-label">{t('Result')}</p>
            <p className="dashboard-result-note">{t('Income minus expenses')}</p>
          </div>
          <strong>{formatMoney(data.resultCents, language)}</strong>
          <div className="dashboard-result-equation">
            <span><small>{t('Total income')}</small><strong>{formatMoney(data.totalIncomeCents, language)}</strong></span>
            <span aria-hidden="true" className="dashboard-minus">−</span>
            <span><small>{t('Total expenses')}</small><strong>{formatMoney(data.totalExpenseCents, language)}</strong></span>
          </div>
        </article>

        <div className="dashboard-detail-row">
          <article className="dashboard-detail dashboard-income">
            <span className="dashboard-detail-mark" aria-hidden="true">＋</span>
            <div><h2>{t('Total income')}</h2><p>{t('Paid ordinary income for')} {periodLabel}.</p></div>
            <strong>{formatMoney(data.totalIncomeCents, language)}</strong>
          </article>
          <article className="dashboard-detail dashboard-expenses">
            <span className="dashboard-detail-mark" aria-hidden="true">−</span>
            <div><h2>{t('Total expenses')}</h2><p>{t('Paid ordinary expenses for')} {periodLabel}.</p></div>
            <strong>{formatMoney(data.totalExpenseCents, language)}</strong>
          </article>
        </div>

        <ForecastComparison title="Realized vs projected" realized={data} forecast={data.forecast} />

        <section aria-label={t('Monthly charts')} className="dashboard-charts">
          <figure className="dashboard-chart">
            <figcaption>
              <h2>{t('Income and expenses')}</h2>
              <p>{t('Paid totals for')} {periodLabel}.</p>
            </figcaption>
            <div
              aria-label={`${t('Income')} ${formatMoney(data.totalIncomeCents, language)}; ${t('Expenses')} ${formatMoney(data.totalExpenseCents, language)}.`}
              className="dashboard-column-chart"
              role="img"
            >
              <div className="dashboard-column-series">
                <strong>{formatMoney(data.totalIncomeCents, language)}</strong>
                <div className="dashboard-column-track"><span className="dashboard-column-income" style={{ height: incomeHeight }} /></div>
                <span>{t('Income')}</span>
              </div>
              <div className="dashboard-column-series">
                <strong>{formatMoney(data.totalExpenseCents, language)}</strong>
                <div className="dashboard-column-track"><span className="dashboard-column-expenses" style={{ height: expenseHeight }} /></div>
                <span>{t('Expenses')}</span>
              </div>
            </div>
            <p className={`dashboard-chart-result${data.resultCents < 0 ? ' is-negative' : ''}`}>
              <span>{t('Result for')} {periodLabel}</span>
              <strong>{formatMoney(data.resultCents, language)}</strong>
            </p>
          </figure>

          <figure className="dashboard-chart">
            <figcaption>
              <h2>{t('Expense mix')}</h2>
              <p>{t('Food is a subset of total expenses, not an extra amount.')}</p>
            </figcaption>
            <div className="dashboard-expense-mix">
              {data.totalExpenseCents === 0 ? (
                <p className="dashboard-chart-empty">{t('No expenses recorded for this period.')}</p>
              ) : (
                <div
                  aria-label={`${t('Expense composition for')} ${periodLabel}: ${t('Food')} ${formatMoney(data.foodExpenseCents, language)}; ${t('Non-Food expenses')} ${formatMoney(nonFoodExpenseCents, language)}.`}
                  className="dashboard-pie-chart"
                  role="img"
                  style={{ background: pieBackground }}
                >
                  <span aria-hidden="true"><small>{t('Total')}</small><strong>{formatMoney(data.totalExpenseCents, language)}</strong></span>
                </div>
              )}
              <ul className="dashboard-chart-legend">
                <li><span className="dashboard-legend-mark dashboard-legend-food" /> <span>{t('Food:')}</span><strong>{formatMoney(data.foodExpenseCents, language)}</strong></li>
                <li><span className="dashboard-legend-mark dashboard-legend-other" /> <span>{t('Non-Food expenses:')}</span><strong>{formatMoney(nonFoodExpenseCents, language)}</strong></li>
              </ul>
            </div>
          </figure>
        </section>

        <section className="dashboard-section" aria-labelledby="household-balances-title">
          <div className="dashboard-section-heading">
            <div><h2 id="household-balances-title">{t('Additional indicators')}</h2><p>{t('Shown separately; never added twice to ordinary totals.')}</p></div>
            <span>{t('End of')} {periodLabel}</span>
          </div>
          <div className="dashboard-balance-list">
            <article className="dashboard-balance-line">
              <div><h3>{t('Food')}</h3><p>{t('Included in total expenses')}</p></div>
              <strong>{formatMoney(data.foodExpenseCents, language)}</strong>
            </article>
            <article className="dashboard-balance-line">
              <div><h3>{t('Vault balance')}</h3><p>{t('Contributions less withdrawals')}</p></div>
              <strong>{formatMoney(data.vaultBalanceCents, language)}</strong>
            </article>
            <article className="dashboard-balance-line">
              <div><h3>{t('Pix outflows')}</h3><p>{t('Legacy Pix register plus paid Food Pix; not an expense total')}</p></div>
              <strong>{formatMoney(data.pixOutflowCents, language)}</strong>
            </article>
            <article className="dashboard-balance-line">
              <div><h3>{t('Loans receivable')}</h3><p>{t('Principal still to be repaid')}</p></div>
              <strong>{formatMoney(data.loanOutstandingPrincipalCents, language)}</strong>
            </article>
            <article className="dashboard-balance-line">
              <div><h3>{t('Investments')}</h3><p>{t('Consolidated household balance')}</p></div>
              {data.investmentAvailability === 'available' && data.investmentBalanceCents !== null
                ? <strong>{formatMoney(data.investmentBalanceCents, language)}</strong>
                : <span className="dashboard-unconfigured">{t('Not configured')}</span>}
            </article>
          </div>
        </section>
        <section className="dashboard-section dashboard-household-snapshot" aria-labelledby="household-snapshot-title">
          <div className="dashboard-section-heading">
            <div><h2 id="household-snapshot-title">{t('Household snapshot')}</h2><p>{t('Account balances and this month’s food budget from Family.')}</p></div>
            <span>{t('End of')} {periodLabel}</span>
          </div>
          {snapshotLoading ? <LoadingIndicator label={t('Loading household snapshot…')} size="inline" /> : snapshotError ? <p className="dashboard-snapshot-empty">{t('Household snapshot could not be loaded. Refresh to try again.')}</p> : snapshot === null ? null : <>
            <div className="dashboard-food-budget-summary">
              <div><span>{t('Food budget')}</span><strong>{snapshot.food.limitCents === null ? t('Not configured') : formatMoney(snapshot.food.limitCents, language)}</strong></div>
              <div><span>{t('Paid food spending')}</span><strong>{formatMoney(snapshot.food.paidConsumptionCents, language)}</strong></div>
              <div><span>{t('Food budget remaining')}</span><strong>{snapshot.food.limitCents === null ? '—' : formatMoney(snapshot.food.limitCents - snapshot.food.paidConsumptionCents, language)}</strong></div>
            </div>
            <div className="dashboard-account-balances">
              <h3>{t('Account balances')}</h3>
              {snapshot.accounts.filter((account) => !account.deleted).length === 0 ? <p className="dashboard-snapshot-empty">{t('No accounts found.')}</p> : <ul>{snapshot.accounts.filter((account) => !account.deleted).map((account) => <li key={account.id}><span>{account.name}{account.active ? '' : ` · ${t('Inactive')}`}</span><strong>{account.balanceCents === null ? t('Unavailable') : formatMoney(account.balanceCents, language)}</strong></li>)}</ul>}
            </div>
          </>}
        </section>
        <p className="dashboard-footnote">{t('Only paid ordinary transactions are included in realized totals. Planned and pending ordinary transactions contribute to the forecast.')}</p>
      </section>
    </section>
  );
}
