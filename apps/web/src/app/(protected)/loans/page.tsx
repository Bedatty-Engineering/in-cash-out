'use client';

import { useCurrentHouseholdId } from '../../../components/app-shell';
import { FundPixManager } from '../../../components/fund-pix-manager';
import { useLanguage } from '../../../components/language-provider';
import { LoadingIndicator } from '../../../components/loading-indicator';

export default function LoansPage() {
  const householdId = useCurrentHouseholdId();
  const { t } = useLanguage();
  if (householdId === undefined) return <main className="content"><LoadingIndicator label={t('Loading loans and repayments…')} size="section" /></main>;
  return <main className="content"><header className="page-heading"><div><p className="story-kicker">{t('Counterparty receivables')}</p><h1>{t('Loans & repayments')}</h1><p className="muted-copy">{t('Track who owes the household and record repayments without mixing principal into common income or expenses.')}</p></div></header><FundPixManager householdId={householdId} /></main>;
}
