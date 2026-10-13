'use client';

import { VaultManager } from '../../../components/vault-manager';
import { useCurrentHouseholdId } from '../../../components/app-shell';
import { useLanguage } from '../../../components/language-provider';
import { LoadingIndicator } from '../../../components/loading-indicator';

export function VaultContent() {
  const householdId = useCurrentHouseholdId();
  const { t } = useLanguage();
  if (householdId === undefined) return <LoadingIndicator label={t('Loading household…')} size="section" />;
  return <VaultManager householdId={householdId} />;
}

export default function VaultPage() {
  const { t } = useLanguage();
  return (
    <main className="content">
      <header className="page-heading"><div><p className="story-kicker">{t('Household reserve')}</p><h1>{t('Vault')}</h1><p className="muted-copy">{t('Keep reserve contributions and withdrawals separate from everyday income and expenses.')}</p></div></header>
      <VaultContent />
    </main>
  );
}
