'use client';

import { InstallmentManager } from '../../../components/installment-manager';
import { useLanguage } from '../../../components/language-provider';
import { TransactionWorkspaceNav } from '../../../components/app-shell';

export default function InstallmentsPage() {
  const { t } = useLanguage();
  return <main className="content"><header className="page-heading"><div><p className="story-kicker">{t('Planned purchases')}</p><h1>{t('Installments')}</h1><p className="muted-copy">{t('Keep each due date, payment, and adjustment connected to its original purchase.')}</p></div></header><TransactionWorkspaceNav pathname="/installments" /><InstallmentManager /></main>;
}
