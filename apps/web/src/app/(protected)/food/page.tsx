'use client';

import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useState, type FormEvent } from 'react';

import { RefreshButton, useCurrentHouseholdId, useRegisterRefreshHandler } from '../../../components/app-shell';
import { useLanguage } from '../../../components/language-provider';
import { LoadingIndicator } from '../../../components/loading-indicator';
import { localizedMutationError } from '../../../lib/api-error';
import { MoneyInput } from '../../../components/money-input';
import { ActionMenu } from '../../../components/action-menu';
import { useAppConfirmation } from '../../../components/confirmation-dialog';

interface FoodBudgetSource {
  readonly id: string;
  readonly name: string;
  readonly limitCents: number;
  readonly standardLimitCents: number;
  readonly startCompetence: string;
  readonly responsibleParty: 'he' | 'she' | 'shared';
  readonly monthlyOverrides: readonly { readonly competence: string; readonly limitCents: number }[];
}

interface MonthlyAmountEdit {
  readonly sourceId: string;
  readonly competence: string;
  readonly limitCents: number | null;
}

interface FoodBudgetView {
  readonly canEdit: boolean;
  readonly competence: string;
  readonly limitCents: number | null;
  readonly consumedCents: number;
  readonly availableCents: number | null;
  readonly consumptionPercent: number | null;
  readonly sources: readonly FoodBudgetSource[];
}

function currentCompetence(): string {
  const parts = new Intl.DateTimeFormat('en-CA', {
    month: '2-digit',
    timeZone: 'America/Sao_Paulo',
    year: 'numeric',
  }).formatToParts(new Date());
  return `${parts.find(({ type }) => type === 'year')?.value}-${parts.find(({ type }) => type === 'month')?.value}`;
}

function formatMoney(amountCents: number, language: 'en' | 'pt-BR'): string {
  return new Intl.NumberFormat(language === 'pt-BR' ? 'pt-BR' : 'en-BR', { currency: 'BRL', style: 'currency' }).format(amountCents / 100);
}

function monthCompetence(year: number, month: number): string {
  return `${year}-${String(month).padStart(2, '0')}`;
}

function formatCompetence(value: string, language: 'en' | 'pt-BR'): string {
  return new Intl.DateTimeFormat(language === 'pt-BR' ? 'pt-BR' : 'en-US', { month: 'long', year: 'numeric', timeZone: 'UTC' })
    .format(new Date(`${value}-01T00:00:00Z`));
}

export function FoodBudgetContent() {
  const { language, t } = useLanguage();
  const { requestConfirmation, confirmationDialog } = useAppConfirmation();
  const householdId = useCurrentHouseholdId();
  const [competence, setCompetence] = useState(currentCompetence);
  const [budget, setBudget] = useState<FoodBudgetView | null>(null);
  const [sourceName, setSourceName] = useState('');
  const [sourceLimitCents, setSourceLimitCents] = useState<number | null>(null);
  const [sourceResponsibleParty, setSourceResponsibleParty] = useState<'he' | 'she' | 'shared'>('shared');
  const [sourceFormOpen, setSourceFormOpen] = useState(false);
  const [editingSourceId, setEditingSourceId] = useState<string | null>(null);
  const [expandedForecastId, setExpandedForecastId] = useState<string | null>(null);
  const [nextYearForecastId, setNextYearForecastId] = useState<string | null>(null);
  const [monthlyAmountEdit, setMonthlyAmountEdit] = useState<MonthlyAmountEdit | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (householdId === undefined) return;
    setLoaded(false);
    setError(null);
    const query = new URLSearchParams({ householdId, competence });
    const response = await fetch(`/api/v1/food-budget?${query.toString()}`, { cache: 'no-store' }).catch(() => undefined);
    if (response === undefined || !response.ok) {
      setError(t('The Food budget could not be loaded. Try again.'));
      setLoaded(true);
      return;
    }
    const nextBudget = await response.json() as FoodBudgetView;
    setBudget(nextBudget);
    setLoaded(true);
  }, [competence, householdId]);

  useRegisterRefreshHandler(load);
  useEffect(() => { void load(); }, [load]);

  function closeSourceForm() {
    setSourceFormOpen(false);
    setEditingSourceId(null);
    setSourceName('');
    setSourceLimitCents(null);
    setSourceResponsibleParty('shared');
  }

  function editSource(source: FoodBudgetSource) {
    setEditingSourceId(source.id);
    setSourceName(source.name);
    setSourceLimitCents(source.standardLimitCents);
    setSourceResponsibleParty(source.responsibleParty);
    setSourceFormOpen(true);
    setError(null);
    setNotice(null);
  }

  async function saveSource(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (householdId === undefined) return;
    const name = sourceName.trim();
    const limitCents = sourceLimitCents;
    if (name.length === 0 || limitCents === null || limitCents <= 0) {
      setError(t('Enter a benefit name and a positive monthly amount.'));
      return;
    }
    setSaving(true);
    setError(null);
    setNotice(null);
    const response = await fetch(editingSourceId === null ? '/api/v1/food-budget/sources' : `/api/v1/food-budget/sources/${editingSourceId}`, {
      method: editingSourceId === null ? 'POST' : 'PATCH',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ householdId, competence, name, limitCents, responsibleParty: sourceResponsibleParty }),
    }).catch(() => undefined);
    if (response === undefined || !response.ok) {
      setError(response?.status === 403
        ? t('Only a household administrator can manage food benefits.')
        : response === undefined
          ? t('The food benefit could not be saved. Try again.')
      : await localizedMutationError(response, t, 'The food benefit could not be saved. Try again.'));
      setSaving(false);
      return;
    }
    const nextBudget = await response.json() as FoodBudgetView;
    setBudget(nextBudget);
    const wasEditing = editingSourceId !== null;
    closeSourceForm();
    setNotice(t(wasEditing ? 'Food benefit updated.' : 'Food benefit added and will repeat monthly.'));
    setSaving(false);
  }

  async function deleteSource(source: FoodBudgetSource) {
    if (householdId === undefined || !await requestConfirmation({ title: t('Remove food benefit?'), message: `${t('Remove')} “${source.name}” ${t('from this month onward?')}`, confirmLabel: t('Remove'), cancelLabel: t('Cancel'), tone: 'danger' })) return;
    setSaving(true);
    setError(null);
    setNotice(null);
    const response = await fetch(`/api/v1/food-budget/sources/${source.id}`, {
      method: 'DELETE',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ householdId, competence }),
    }).catch(() => undefined);
    if (response === undefined || !response.ok) {
      setError(response?.status === 403
        ? t('Only a household administrator can manage food benefits.')
        : response === undefined
          ? t('The food benefit could not be removed. Try again.')
          : await localizedMutationError(response, t, 'The food benefit could not be removed. Try again.'));
      setSaving(false);
      return;
    }
    setBudget(await response.json() as FoodBudgetView);
    if (editingSourceId === source.id) closeSourceForm();
    setNotice(t('Food benefit removed from this month onward.'));
    setSaving(false);
  }

  async function saveMonthlyAmount(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (householdId === undefined || monthlyAmountEdit === null) return;
    if (monthlyAmountEdit.limitCents === null || monthlyAmountEdit.limitCents <= 0) {
      setError(t('Enter a benefit name and a positive monthly amount.'));
      return;
    }
    setSaving(true);
    setError(null);
    setNotice(null);
    const response = await fetch(`/api/v1/food-budget/sources/${monthlyAmountEdit.sourceId}/monthly-amount`, {
      method: 'PUT',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ householdId, competence: monthlyAmountEdit.competence, limitCents: monthlyAmountEdit.limitCents }),
    }).catch(() => undefined);
    if (response === undefined || !response.ok) {
      setError(response?.status === 403
        ? t('Only a household administrator can manage food benefits.')
        : response === undefined
          ? t('The monthly benefit amount could not be saved. Try again.')
          : await localizedMutationError(response, t, 'The monthly benefit amount could not be saved. Try again.'));
      setSaving(false);
      return;
    }
    setBudget(await response.json() as FoodBudgetView);
    setMonthlyAmountEdit(null);
    setNotice(t('This month’s food benefit amount was updated.'));
    setSaving(false);
  }

  function forecastCompetences(source: FoodBudgetSource, year: number, firstMonth: number): string[] {
    const sourceYear = Number(source.startCompetence.slice(0, 4));
    if (sourceYear > year) return [];
    const start = sourceYear < year ? firstMonth : Math.max(firstMonth, Number(source.startCompetence.slice(5, 7)));
    return Array.from({ length: 13 - start }, (_, index) => monthCompetence(year, start + index));
  }

  if (householdId === undefined) return <LoadingIndicator label={t('Loading Food budget…')} size="section" />;
  const percentage = budget?.consumptionPercent ?? 0;
  const progress = Math.max(0, Math.min(100, percentage));

  return (
    <div className="food-budget-content">
      {confirmationDialog}
      {error === null ? null : <p className="form-error" role="alert">{error}</p>}
      {notice === null ? null : <p className="food-notice" role="status">{notice}</p>}

      {!loaded ? <LoadingIndicator label={t('Loading Food budget…')} size="section" /> : budget === null ? null : (
        <>
          <section className="account-total food-total" aria-label={t('Monthly Food budget')}>
            <div><div className="account-total-kicker-row"><span className="panel-kicker">{t('Monthly spending plan')} · {competence}</span></div><h2>{t('Food spending this month')}</h2></div>
            <p className="account-total-count">{formatMoney(budget.consumedCents, language)}</p>
            <div className="account-total-breakdown"><span>{t('Monthly limit')} <strong>{budget.limitCents === null ? t('Not configured') : formatMoney(budget.limitCents, language)}</strong></span>{budget.availableCents === null ? null : <span>{budget.availableCents < 0 ? t('Over limit') : t('Available this month')} <strong>{formatMoney(Math.abs(budget.availableCents), language)}{budget.availableCents < 0 ? ` ${t('over')}` : ''}</strong></span>}</div>
            {budget.limitCents === null ? null : <progress aria-label={t('Food budget consumption')} className="food-progress" max="100" value={progress} />}
          </section>

          <div className="food-source-section">
            <header className="account-list-heading food-section-heading">
              <h2 id="food-overview-title">{t('Food benefit sources')}</h2>
              <div className="food-period-actions">
                {budget.canEdit ? <button aria-controls="food-source-form" aria-expanded={sourceFormOpen} className="button button-primary" onClick={() => { if (sourceFormOpen) closeSourceForm(); else { setEditingSourceId(null); setSourceName(''); setSourceLimitCents(null); setSourceResponsibleParty('shared'); setSourceFormOpen(true); } }} type="button">{t('Add food benefit')}</button> : null}
                <RefreshButton disabled={!loaded} />
              </div>
            </header>

            <section className="account-card food-overview" aria-labelledby="food-overview-title">
            {budget.sources.length === 0 ? <p className="food-empty-note">{t('Add one or more monthly food benefits to see the combined available budget.')}</p> : (
              <ul className="food-source-list">{budget.sources.map((source) => (
                <li key={source.id}>
                  <details className="food-source-item">
                    <summary><span className="food-source-name"><strong>{source.name}</strong><small>{t(source.responsibleParty === 'he' ? 'He' : source.responsibleParty === 'she' ? 'She' : 'Shared')}</small></span><strong>{formatMoney(source.limitCents, language)}</strong></summary>
                    <div className="food-source-item-meta"><p>{t('Repeats monthly from')} {formatCompetence(source.startCompetence, language)}</p>
                    {budget.canEdit ? <div className="food-source-actions">
                      <button className="button button-secondary" disabled={saving} onClick={() => editSource(source)} type="button">{t('Edit general')}</button>
                      <ActionMenu><button className="button button-danger" disabled={saving} onClick={() => void deleteSource(source)} type="button">{t('Remove')}</button></ActionMenu>
                    </div> : null}</div>
                    <section className="food-forecast" aria-label={`${source.name} · ${t('Monthly forecast')}`}>
                      <button aria-expanded={expandedForecastId === source.id} className="food-forecast-toggle" onClick={() => { setExpandedForecastId(expandedForecastId === source.id ? null : source.id); setMonthlyAmountEdit(null); }} type="button">
                        <span aria-hidden="true">{expandedForecastId === source.id ? '▾' : '▸'}</span> {t('Monthly forecast')}
                      </button>
                      {expandedForecastId !== source.id ? null : <div className="food-forecast-content">
                        <h3>{t('This year')} · {competence.slice(0, 4)}</h3>
                        <ul className="food-forecast-list">{forecastCompetences(source, Number(competence.slice(0, 4)), Number(competence.slice(5, 7))).map((month) => {
                          const override = source.monthlyOverrides.find((item) => item.competence === month);
                          const amountCents = override?.limitCents ?? source.standardLimitCents;
                          const editing = monthlyAmountEdit?.sourceId === source.id && monthlyAmountEdit.competence === month;
                          return <li key={month}>
                            <div className="food-forecast-row"><span>{formatCompetence(month, language)}</span><strong>{formatMoney(amountCents, language)}{override === undefined ? null : <small>{t('Adjusted month')}</small>}</strong>
                              {budget.canEdit ? <button className="button button-secondary" disabled={saving} onClick={() => { setMonthlyAmountEdit(editing ? null : { sourceId: source.id, competence: month, limitCents: amountCents }); setError(null); }} type="button">{t(editing ? 'Cancel' : 'Edit month')}</button> : null}
                            </div>
                            {editing ? <form className="food-month-edit-form" onSubmit={(event) => void saveMonthlyAmount(event)}>
                              <label>{t('Amount for this month')}<MoneyInput name="monthAmount" onAmountCentsChange={(amount) => setMonthlyAmountEdit({ sourceId: source.id, competence: month, limitCents: amount ?? null })} required valueCents={monthlyAmountEdit.limitCents} /></label>
                              <button aria-busy={saving} className="button button-primary" disabled={saving} type="submit">{saving ? <LoadingIndicator label={t('Saving…')} size="inline" /> : t('Save month')}</button>
                            </form> : null}
                          </li>;
                        })}</ul>
                        <button aria-expanded={nextYearForecastId === source.id} className="button button-secondary food-next-year-toggle" onClick={() => setNextYearForecastId(nextYearForecastId === source.id ? null : source.id)} type="button">
                          {t(nextYearForecastId === source.id ? 'Hide next year' : 'Show next year forecast')} · {Number(competence.slice(0, 4)) + 1} (12)
                        </button>
                        {nextYearForecastId !== source.id ? null : <ul aria-label={`${t('Next year')} · ${Number(competence.slice(0, 4)) + 1}`} className="food-forecast-list food-next-year-list">{forecastCompetences(source, Number(competence.slice(0, 4)) + 1, 1).map((month) => {
                          const override = source.monthlyOverrides.find((item) => item.competence === month);
                          const amountCents = override?.limitCents ?? source.standardLimitCents;
                          const editing = monthlyAmountEdit?.sourceId === source.id && monthlyAmountEdit.competence === month;
                          return <li key={month}>
                            <div className="food-forecast-row"><span>{formatCompetence(month, language)}</span><strong>{formatMoney(amountCents, language)}{override === undefined ? null : <small>{t('Adjusted month')}</small>}</strong>
                              {budget.canEdit ? <button className="button button-secondary" disabled={saving} onClick={() => setMonthlyAmountEdit(editing ? null : { sourceId: source.id, competence: month, limitCents: amountCents })} type="button">{t(editing ? 'Cancel' : 'Edit month')}</button> : null}
                            </div>
                            {editing ? <form className="food-month-edit-form" onSubmit={(event) => void saveMonthlyAmount(event)}>
                              <label>{t('Amount for this month')}<MoneyInput name="monthAmount" onAmountCentsChange={(amount) => setMonthlyAmountEdit({ sourceId: source.id, competence: month, limitCents: amount ?? null })} required valueCents={monthlyAmountEdit.limitCents} /></label>
                              <button aria-busy={saving} className="button button-primary" disabled={saving} type="submit">{saving ? <LoadingIndicator label={t('Saving…')} size="inline" /> : t('Save month')}</button>
                            </form> : null}
                          </li>;
                        })}</ul>}
                      </div>}
                    </section>
                  </details>
                </li>
              ))}</ul>
            )}
            {budget.canEdit && sourceFormOpen ? <form className="food-source-form" id="food-source-form" onSubmit={(event) => void saveSource(event)}>
              {editingSourceId === null ? null : <p className="food-general-edit-note">{t('This changes the recurring standard from this month onward. Earlier months and individual month adjustments are preserved.')}</p>}
              <label>{t('Food benefit name')}<input autoComplete="off" maxLength={100} onChange={(event) => setSourceName(event.currentTarget.value)} required value={sourceName} /></label>
              <label>{t('Belongs to')}<select onChange={(event) => setSourceResponsibleParty(event.currentTarget.value as 'he' | 'she' | 'shared')} value={sourceResponsibleParty}><option value="he">{t('He')}</option><option value="she">{t('She')}</option><option value="shared">{t('Shared')}</option></select></label>
              <label>{t('Monthly amount')}<MoneyInput name="sourceLimit" onAmountCentsChange={(amount) => setSourceLimitCents(amount ?? null)} required valueCents={sourceLimitCents} /></label>
              <div className="food-source-form-actions">
                <button aria-busy={saving} className="button button-primary" disabled={saving} type="submit">{saving ? <LoadingIndicator label={t('Saving…')} size="inline" /> : t(editingSourceId === null ? 'Save food benefit' : 'Save changes')}</button>
                {editingSourceId === null ? null : <button className="button button-secondary" disabled={saving} onClick={closeSourceForm} type="button">{t('Cancel')}</button>}
              </div>
            </form> : null}
            </section>
          </div>

        </>
      )}
    </div>
  );
}

export default function FoodBudgetPage() {
  const router = useRouter();
  const { t } = useLanguage();
  useEffect(() => { router.replace('/household?section=food'); }, [router]);
  return <main className="content"><LoadingIndicator label={t('Loading household food budget…')} size="section" /></main>;
}
