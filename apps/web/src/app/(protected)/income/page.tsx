'use client';

import { useCallback, useEffect, useState } from 'react';

import { useCurrentHouseholdId, useCurrentUserId, useRegisterRefreshHandler } from '../../../components/app-shell';
import { useLanguage } from '../../../components/language-provider';
import { IncomeOverview } from '../../../components/income-overview';
import type { IncomeCreditAccount, IncomeSource } from '../../../components/income-source-form';
import { LoadingIndicator } from '../../../components/loading-indicator';

export function IncomeContent() {
  const { t } = useLanguage();
  const householdId = useCurrentHouseholdId();
  const userId = useCurrentUserId();
  const [sources, setSources] = useState<readonly IncomeSource[]>([]);
  const [accounts, setAccounts] = useState<readonly IncomeCreditAccount[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (householdId === undefined) return;
    setLoaded(false);
    const query = `householdId=${encodeURIComponent(householdId)}&limit=100`;
    const [sourcesResponse, accountsResponse] = await Promise.all([
      fetch(`/api/v1/income-sources?${query}`, { cache: 'no-store' }).catch(() => undefined),
      fetch(`/api/v1/accounts?${query}`, { cache: 'no-store' }).catch(() => undefined),
    ]);
    if (sourcesResponse === undefined || !sourcesResponse.ok || accountsResponse === undefined || !accountsResponse.ok) {
      setError(t('Income sources could not be loaded. Try again.'));
      setLoaded(true);
      return;
    }
    setError(null);
    const [sourceData, accountData] = await Promise.all([sourcesResponse.json(), accountsResponse.json()]);
    setSources(sourceData as readonly IncomeSource[]);
    setAccounts(accountData as readonly IncomeCreditAccount[]);
    setLoaded(true);
  }, [householdId]);

  useRegisterRefreshHandler(load);
  useEffect(() => { void load(); }, [load]);

  if (householdId === undefined) return <LoadingIndicator label={t('Loading income…')} size="section" />;

  return (
    <>
      {error === null ? null : <p className="form-error" role="alert">{error}</p>}
      {!loaded ? <LoadingIndicator label={t('Loading income sources…')} size="section" /> : (
        <IncomeOverview accounts={accounts} householdId={householdId} {...(userId === undefined ? {} : { participantUserId: userId })} sources={sources} onChanged={() => void load()} />
      )}
    </>
  );
}

export default function IncomePage() {
  const { t } = useLanguage();
  return (
    <main className="content">
      <div className="page-heading">
        <div><p className="panel-kicker">{t('Household income setup')}</p><h1>{t('Income')}</h1><p className="muted-copy">{t('Configure each household income source and its net amounts.')}</p></div>
      </div>
      <IncomeContent />
    </main>
  );
}
