'use client';

import type { DashboardMonthlyResponse } from '@in-cash-out/contracts/dashboard';
import { useLanguage } from './language-provider';

type Forecast = DashboardMonthlyResponse['forecast'];

interface ForecastComparisonProps {
  readonly title: string;
  readonly forecast: Forecast;
  readonly realized: { readonly totalIncomeCents: number; readonly totalExpenseCents: number; readonly resultCents: number };
}

function money(cents: number, language: 'en' | 'pt-BR'): string {
  return new Intl.NumberFormat(language === 'pt-BR' ? 'pt-BR' : 'en-BR', { style: 'currency', currency: 'BRL' }).format(cents / 100);
}

export function ForecastComparison({ title, forecast, realized }: ForecastComparisonProps) {
  const { language, t } = useLanguage();
  const empty = forecast.remaining.totalIncomeCents === 0 && forecast.remaining.totalExpenseCents === 0;

  return <section className="forecast-comparison" aria-label={t(title)}>
    <div className="forecast-heading"><h2>{t(title)}</h2><p>{t('Ordinary income and expenses by accounting period.')}</p></div>
    <div className="forecast-comparison-grid">
      <div className="forecast-column forecast-realized">
        <h3>{t('Realized')}</h3>
        <dl><div><dt>{t('Income')}</dt><dd>{money(realized.totalIncomeCents, language)}</dd></div><div><dt>{t('Expenses')}</dt><dd>{money(realized.totalExpenseCents, language)}</dd></div><div><dt>{t('Result')}</dt><dd>{money(realized.resultCents, language)}</dd></div></dl>
      </div>
      <div className="forecast-column forecast-remaining">
        <h3>{t('Remaining forecast')}</h3>
        {empty ? <p className="forecast-empty">{t('No planned or pending items in this period.')}</p> : null}
        <div className="forecast-status-grid">
          <div><h4>{t('Planned')}</h4><p>{t('Income')} <strong>{money(forecast.planned.totalIncomeCents, language)}</strong></p><p>{t('Expenses')} <strong>{money(forecast.planned.totalExpenseCents, language)}</strong></p></div>
          <div><h4>{t('Pending')}</h4><p>{t('Income')} <strong>{money(forecast.pending.totalIncomeCents, language)}</strong></p><p>{t('Expenses')} <strong>{money(forecast.pending.totalExpenseCents, language)}</strong></p></div>
        </div>
        <p className="forecast-remaining-total"><span>{t('Remaining income')} <strong>{money(forecast.remaining.totalIncomeCents, language)}</strong></span><span>{t('Remaining expenses')} <strong>{money(forecast.remaining.totalExpenseCents, language)}</strong></span></p>
      </div>
      <div className="forecast-column forecast-projected">
        <h3>{t('Projected')}</h3>
        <dl><div><dt>{t('Projected income')}</dt><dd>{money(forecast.projected.totalIncomeCents, language)}</dd></div><div><dt>{t('Projected expenses')}</dt><dd>{money(forecast.projected.totalExpenseCents, language)}</dd></div><div><dt>{t('Projected result')}</dt><dd>{money(forecast.projected.resultCents, language)}</dd></div></dl>
      </div>
    </div>
  </section>;
}
