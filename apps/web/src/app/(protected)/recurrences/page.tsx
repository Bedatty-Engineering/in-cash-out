'use client';

import { RecurrenceManager } from '../../../components/recurrence-manager';
import { useLanguage } from '../../../components/language-provider';
import { TransactionWorkspaceNav } from '../../../components/app-shell';

export default function RecurrencesPage() {
  const { t } = useLanguage();
  return (
    <main className="content">
      <header className="page-heading">
        <div><p className="story-kicker">{t('Plan ahead')}</p><h1>{t('Recurring')}</h1><p className="muted-copy">{t('Manage schedules without changing paid or individually edited transactions.')}</p></div>
      </header>
      <TransactionWorkspaceNav pathname="/recurrences" />
      <RecurrenceManager />
    </main>
  );
}
