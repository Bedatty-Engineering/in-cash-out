'use client';

import { useCallback, useEffect, useRef, useState } from 'react';

import type { DashboardAnnualResponse, DashboardMonthlyResponse } from '@in-cash-out/contracts/dashboard';
import type { MonthlyClosePreviewResponse } from '@in-cash-out/contracts/monthly-close';
import { AnnualDashboardView, type AnnualFilters } from '../../../components/annual-dashboard';
import { RefreshButton, useCurrentHouseholdId, useRegisterRefreshHandler } from '../../../components/app-shell';
import { useLanguage } from '../../../components/language-provider';
import { LoadingIndicator } from '../../../components/loading-indicator';
import { MonthlyDashboardView, type DashboardHouseholdSnapshot } from '../../../components/monthly-dashboard';

function currentCompetence(): string {
  const parts = new Intl.DateTimeFormat('en-CA', {
    month: '2-digit',
    timeZone: 'America/Sao_Paulo',
    year: 'numeric',
  }).formatToParts(new Date());
  return `${parts.find(({ type }) => type === 'year')?.value}-${parts.find(({ type }) => type === 'month')?.value}`;
}

interface ReferenceOption { readonly id: string; readonly name: string }
export interface AccountReferenceOption extends ReferenceOption {
  readonly active: boolean;
  readonly balanceClass: 'asset' | 'credit_card_liability' | null;
  readonly opening: { readonly asOfDate: string } | null;
}

export async function loadDashboardReferences(householdId: string): Promise<{
  readonly accounts: readonly AccountReferenceOption[];
  readonly categories: readonly ReferenceOption[];
}> {
  async function allPages<T extends ReferenceOption>(resource: 'accounts' | 'categories'): Promise<readonly T[]> {
    const items: T[] = [];
    for (let offset = 0; ; offset += 100) {
      const query = `householdId=${encodeURIComponent(householdId)}&limit=100${offset === 0 ? '' : `&offset=${offset}`}`;
      const response = await fetch(`/api/v1/${resource}?${query}`, { cache: 'no-store' });
      if (!response.ok) throw new Error('Dashboard references request failed');
      const page = await response.json() as readonly T[];
      items.push(...page);
      if (page.length < 100) return items;
    }
  }
  const [accounts, categories] = await Promise.all([allPages<AccountReferenceOption>('accounts'), allPages<ReferenceOption>('categories')]);
  return { accounts, categories };
}

export function createLatestRequest() {
  let generation = 0;
  return { begin: () => ++generation, isCurrent: (id: number) => id === generation, invalidate: () => { generation += 1; } };
}

export function dashboardDisplayState(input: {
  readonly householdId: string | undefined;
  readonly mode: 'monthly' | 'annual';
  readonly loading: boolean;
  readonly error: boolean;
  readonly referenceError: boolean;
  readonly referencesHouseholdId: string | undefined;
  readonly dataMode: 'monthly' | 'annual' | null;
  readonly year?: string;
  readonly dataKey?: string | null;
  readonly requestKey?: string;
}): 'loading' | 'error' | 'ready' | 'invalid-year' {
  if (input.mode === 'annual' && input.year !== undefined && !/^[1-9]\d{3}$/.test(input.year)) return 'invalid-year';
  if (input.householdId === undefined || input.loading) return 'loading';
  if (input.error || input.referenceError) return 'error';
  if (input.mode === 'annual' && input.referencesHouseholdId !== input.householdId) return 'loading';
  if (input.dataMode === null) return 'error';
  if (input.dataMode !== input.mode) return 'loading';
  if (input.requestKey !== undefined && input.dataKey !== input.requestKey) return 'loading';
  return 'ready';
}

export default function DashboardPage() {
  const { t } = useLanguage();
  const householdId = useCurrentHouseholdId();
  const [competence, setCompetence] = useState(currentCompetence);
  const [mode, setMode] = useState<'monthly' | 'annual'>('monthly');
  const [year, setYear] = useState(() => currentCompetence().slice(0, 4));
  const [filters, setFilters] = useState<AnnualFilters>({ responsibleParty: '', accountId: '', categoryId: '' });
  const [data, setData] = useState<DashboardMonthlyResponse | DashboardAnnualResponse | null>(null);
  const [monthlySnapshot, setMonthlySnapshot] = useState<DashboardHouseholdSnapshot | null>(null);
  const [monthlySnapshotError, setMonthlySnapshotError] = useState(false);
  const [monthlySnapshotLoading, setMonthlySnapshotLoading] = useState(false);
  const [references, setReferences] = useState<{ readonly householdId: string; readonly accounts: readonly ReferenceOption[]; readonly categories: readonly ReferenceOption[] } | null>(null);
  const [referenceError, setReferenceError] = useState(false);
  const [error, setError] = useState(false);
  const [loading, setLoading] = useState(true);
  const dashboardRequests = useRef(createLatestRequest());
  const referenceRequests = useRef(createLatestRequest());
  const [dataKey, setDataKey] = useState<string | null>(null);
  const requestKey = `${householdId ?? ''}|${mode}|${mode === 'monthly' ? competence : `${year}|${filters.responsibleParty}|${filters.accountId}|${filters.categoryId}`}`;

  const loadReferences = useCallback(async () => {
    if (householdId === undefined) return;
    const request = referenceRequests.current.begin();
    setReferenceError(false);
    try {
      const result = await loadDashboardReferences(householdId);
      if (referenceRequests.current.isCurrent(request)) setReferences({ householdId, ...result });
    } catch {
      if (referenceRequests.current.isCurrent(request)) setReferenceError(true);
    }
  }, [householdId]);

  useEffect(() => {
    if (mode === 'annual' && householdId !== undefined && references?.householdId !== householdId && !referenceError) {
      void loadReferences();
    }
  }, [householdId, loadReferences, mode, referenceError, references]);

  useEffect(() => () => referenceRequests.current.invalidate(), [householdId]);

  const loadDashboard = useCallback(async () => {
    if (householdId === undefined) return;
    const request = dashboardRequests.current.begin();
    setLoading(true);
    setError(false);
    if (mode === 'annual' && !/^[1-9]\d{3}$/.test(year)) { setData(null); setDataKey(null); setLoading(false); return; }
    const query = mode === 'monthly'
      ? new URLSearchParams({ householdId, competence })
      : new URLSearchParams({ householdId, year, ...Object.fromEntries(Object.entries(filters).filter(([, value]) => value !== '')) });
    try {
      if (mode === 'annual') {
        const response = await fetch(`/api/v1/dashboard/annual?${query.toString()}`, { cache: 'no-store' });
        if (!response.ok) throw new Error('Dashboard request failed');
        const result = await response.json() as DashboardAnnualResponse;
        if (dashboardRequests.current.isCurrent(request)) { setData(result); setDataKey(requestKey); }
      } else {
        setMonthlySnapshotLoading(true);
        setMonthlySnapshotError(false);
        const snapshotQuery = new URLSearchParams({ householdId, competence });
        const [response, snapshotResponse] = await Promise.all([
          fetch(`/api/v1/dashboard/monthly?${query.toString()}`, { cache: 'no-store' }),
          fetch(`/api/v1/monthly-close/preview?${snapshotQuery.toString()}`, { cache: 'no-store' }).catch(() => undefined),
        ]);
        if (!response.ok) throw new Error('Dashboard request failed');
        const result = await response.json() as DashboardMonthlyResponse;
        if (dashboardRequests.current.isCurrent(request)) { setData(result); setDataKey(requestKey); }
        if (dashboardRequests.current.isCurrent(request)) {
          if (snapshotResponse?.ok) {
            try {
              const snapshot = await snapshotResponse.json() as MonthlyClosePreviewResponse;
              setMonthlySnapshot({ accounts: snapshot.accounts, food: snapshot.food });
            } catch {
              setMonthlySnapshot(null);
              setMonthlySnapshotError(true);
            }
          } else {
            setMonthlySnapshot(null);
            setMonthlySnapshotError(true);
          }
          setMonthlySnapshotLoading(false);
        }
      }
    } catch {
      if (dashboardRequests.current.isCurrent(request)) {
        setError(true);
        if (mode === 'monthly') {
          setMonthlySnapshot(null);
          setMonthlySnapshotError(true);
          setMonthlySnapshotLoading(false);
        }
      }
    } finally {
      if (dashboardRequests.current.isCurrent(request)) setLoading(false);
    }
  }, [competence, filters, householdId, mode, requestKey, year]);

  useRegisterRefreshHandler(useCallback(async () => {
    await Promise.all([loadDashboard(), ...(mode === 'annual' ? [loadReferences()] : [])]);
  }, [loadDashboard, loadReferences, mode]));
  useEffect(() => { void loadDashboard(); return () => dashboardRequests.current.invalidate(); }, [loadDashboard]);

  const displayState = dashboardDisplayState({
    householdId, mode, loading, error, referenceError, year, dataKey, requestKey,
    referencesHouseholdId: references?.householdId,
    dataMode: data === null ? null : 'months' in data ? 'annual' : 'monthly',
  });

  return <>
    <main className="content dashboard-page">
      <header className="page-heading dashboard-page-heading">
        <div><p className="panel-kicker">{t('Your shared ledger')}</p><h1>{t('Dashboard')}</h1><p className="muted-copy">{t('Understand your household finances at a glance.')}</p></div>
        <RefreshButton disabled={loading} />
      </header>
      <nav aria-label={t('Dashboard range')} className="dashboard-mode"><button aria-current={mode === 'monthly' ? 'page' : undefined} onClick={() => setMode('monthly')} type="button">{t('Monthly')}</button><button aria-current={mode === 'annual' ? 'page' : undefined} onClick={() => setMode('annual')} type="button">{t('Annual')}</button></nav>
      {displayState === 'invalid-year' ? <AnnualDashboardView data={null} year={year} filters={filters} accounts={references?.accounts ?? []} categories={references?.categories ?? []} onYearChange={setYear} onFilterChange={setFilters} /> : displayState === 'loading' ? <LoadingIndicator label={t('Loading your dashboard…')} size="section" /> : displayState === 'error' ? (
        <section className="dashboard-error" role="alert"><h2>{t('Dashboard could not be loaded')}</h2><p>{t('Check your connection and try again. Your transactions have not been changed.')}</p><button className="button button-primary" onClick={() => { void loadDashboard(); if (mode === 'annual' && referenceError) void loadReferences(); }} type="button">{t('Try again')}</button></section>
      ) : mode === 'annual' ? <AnnualDashboardView data={data as DashboardAnnualResponse} year={year} filters={filters} accounts={references?.accounts ?? []} categories={references?.categories ?? []} onYearChange={setYear} onFilterChange={setFilters} /> : <MonthlyDashboardView competence={competence} data={data as DashboardMonthlyResponse} onCompetenceChange={setCompetence} snapshot={monthlySnapshot} snapshotLoading={monthlySnapshotLoading} snapshotError={monthlySnapshotError} />}
    </main>
  </>;
}
