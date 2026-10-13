'use client';

import { useCallback, useState } from 'react';

import { calculateConfiguredIncomeTotals, formatIncomeMoney } from './income-display';
import { IncomeSourceForm, type IncomeCreditAccount, type IncomeSource } from './income-source-form';
import { IncomeSourceDialog } from './income-source-dialog';
import { useLanguage } from './language-provider';
import { ActionMenu } from './action-menu';
import { RefreshButton } from './app-shell';
import { useAppConfirmation } from './confirmation-dialog';

interface IncomeOverviewProps {
  readonly accounts?: readonly IncomeCreditAccount[];
  readonly householdId: string;
  readonly participantUserId?: string;
  readonly sources: readonly IncomeSource[];
  readonly onChanged: () => void;
}

type EditorState = { readonly sourceKind: 'participant' | 'company'; readonly source?: IncomeSource } | null;

export function IncomeOverview({ accounts = [], householdId, participantUserId, sources, onChanged }: IncomeOverviewProps) {
  const { language, t } = useLanguage();
  const { requestConfirmation, confirmationDialog } = useAppConfirmation();
  const [editor, setEditor] = useState<EditorState>(null);
  const [error, setError] = useState<string | null>(null);
  const participants = sources.filter((source) => source.sourceKind === 'participant');
  const companies = sources.filter((source) => source.sourceKind === 'company');
  const {
    allocatedByCompanyId,
    companyRemainderById,
    companyTotalCents: companyTotal,
    householdTotalCents: householdTotal,
    participantTotalCents: participantTotal,
  } = calculateConfiguredIncomeTotals(sources);
  const companyNameById = new Map(companies.map((company) => [company.id, company.name]));
  const accountNameById = new Map(accounts.map((account) => [account.id, account.name]));
  const closeEditor = useCallback(() => setEditor(null), []);

  async function remove(source: IncomeSource) {
    if (!await requestConfirmation({ title: t('Remove income source?'), message: `${t('Remove')} “${source.name}” ${t('from the active list?')}`, confirmLabel: t('Remove'), cancelLabel: t('Cancel'), tone: 'danger' })) return;
    setError(null);
    try {
      const response = await fetch(`/api/v1/income-sources/${source.id}?householdId=${encodeURIComponent(householdId)}`, { method: 'DELETE' });
      if (!response.ok) {
        setError(t('The income source could not be removed.'));
        return;
      }
      onChanged();
    } catch {
      setError(t('The income source could not be removed. Check your connection and try again.'));
    }
  }

  function openEditor(sourceKind: 'participant' | 'company', source?: IncomeSource) {
    setEditor({ sourceKind, ...(source === undefined ? {} : { source }) });
  }

  function renderGroup(title: string, groupSources: readonly IncomeSource[], total: bigint, showCompanyRemainders = false) {
    return (
      <section className="income-card" aria-label={title}>
        <div className="income-summary-heading"><div><h2>{title}</h2><p>{t(showCompanyRemainders ? 'Remaining after linked PF salaries' : 'Configured monthly amount')}</p></div><strong>{formatIncomeMoney(total, language)}</strong></div>
        {groupSources.length === 0 ? <p className="empty-copy">{t('No income sources added yet.')}</p> : (
          <ul className="income-source-list">
            {groupSources.map((source) => (
              <li className="income-source-summary" key={source.id}>
                <div className="income-source-details"><h3>{source.name}</h3><p>{source.sourceKind === 'participant' ? t('Personal income · PF') : t('Company income · PJ')}</p>{source.accountId == null ? null : <small>{t('Monthly credit account')}: {accountNameById.get(source.accountId) ?? t('Unavailable account')} · {t('Day')} {source.monthlyCreditDay ?? 1}{source.automaticCreditStartDate == null ? '' : ` · ${t('Starts')} ${source.automaticCreditStartDate}`}</small>}{source.payingCompanySourceId == null ? null : <small>{t('Paid by')}: {companyNameById.get(source.payingCompanySourceId) ?? t('Unavailable company')}</small>}{source.thirteenthNetAmountCents === null ? null : <small>{t('13th salary')}: {formatIncomeMoney(source.thirteenthNetAmountCents, language)}</small>}{source.monthlyGrossAmountCents == null ? source.sourceKind === 'company' ? <small>{t('Source amount')}: {formatIncomeMoney(source.monthlyNetAmountCents, language)}</small> : null : <small>{t(source.sourceKind === 'company' ? 'Gross company amount' : 'Gross monthly income')}: {formatIncomeMoney(source.monthlyGrossAmountCents, language)}</small>}{(source.monthlyDeductionItems?.length ?? 0) > 0 ? source.monthlyDeductionItems?.map((item, index) => <small key={`${source.id}-deduction-${index}`}>{item.title}: −{formatIncomeMoney(item.amountCents, language)}</small>) : source.monthlyDeductionsAmountCents == null ? null : <small>{t('Monthly deductions')}: −{formatIncomeMoney(source.monthlyDeductionsAmountCents, language)}</small>}{source.sourceKind === 'company' ? <><small>{t('Net PJ amount before linked PF salaries')}: {formatIncomeMoney(source.monthlyNetAmountCents, language)}</small><small>{t('Linked PF salaries')}: −{formatIncomeMoney(allocatedByCompanyId.get(source.id) ?? 0n, language)}</small></> : null}</div>
                <div className="income-source-controls"><strong>{formatIncomeMoney(source.sourceKind === 'company' ? companyRemainderById.get(source.id) ?? BigInt(source.monthlyNetAmountCents) : source.monthlyNetAmountCents, language)}</strong><button className="button button-secondary" onClick={() => openEditor(source.sourceKind, source)} type="button">{t('Edit')}</button><ActionMenu><button aria-label={`${t('Remove')} ${source.name}`} className="button button-danger" onClick={() => void remove(source)} type="button">{t('Remove')}</button></ActionMenu></div>
              </li>
            ))}
          </ul>
        )}
      </section>
    );
  }

  return (
    <div className="income-overview">
      <section className="income-total" aria-labelledby="income-total-title">
        <div>
          <div className="income-total-kicker-row">
            <span className="income-summary-help">
              <button aria-describedby="configured-income-help" aria-label={t('About configured income')} type="button">?</button>
              <span className="income-summary-tooltip" id="configured-income-help" role="tooltip">
                {t('Configured amounts only. Actual income is recorded in Transactions.')}{' '}{t('Linked PF salaries are included once and deducted from the matching PJ remainder.')}
              </span>
            </span>
            <p className="panel-kicker">{t('Configured monthly income')}</p>
          </div>
          <h2 id="income-total-title">{t('Household total')}</h2>
        </div>
        <p className="income-total-amount" aria-live="polite">{formatIncomeMoney(householdTotal, language)}</p>
        <div className="income-total-breakdown">
          <span>{t('Personal income · PF')} <strong>{formatIncomeMoney(participantTotal, language)}</strong></span>
          <span>{t('Company income · PJ')} <strong>{formatIncomeMoney(companyTotal, language)}</strong></span>
        </div>
      </section>

      {error === null ? null : <p className="form-error" role="alert">{error}</p>}
      <header className="income-source-section-heading">
        <h2>{t('Income sources')}</h2>
        <div className="account-list-actions"><RefreshButton /><button className="button button-primary" onClick={() => openEditor('participant')} type="button">{t('Add income source')}</button></div>
      </header>
      <div className="income-grid">
        {renderGroup(t('Personal income · PF'), participants, participantTotal)}
        {renderGroup(t('Company income · PJ'), companies, companyTotal, true)}
      </div>
      {editor === null ? null : <IncomeSourceDialog onClose={closeEditor} title={editor.source === undefined ? t('Add income source') : t('Edit income source')}>
        {editor.source === undefined ? <div className="income-type-picker" aria-label={t('Income type')}><span>{t('Choose income type')}</span><div><button aria-pressed={editor.sourceKind === 'participant'} className="button button-secondary" onClick={() => openEditor('participant')} type="button">PF</button><button aria-pressed={editor.sourceKind === 'company'} className="button button-secondary" onClick={() => openEditor('company')} type="button">PJ</button></div></div> : <p className="income-modal-source-type">{editor.sourceKind === 'participant' ? t('Personal income · PF') : t('Company income · PJ')}</p>}
        <IncomeSourceForm key={`${editor.sourceKind}-${editor.source?.id ?? 'new'}`} accounts={accounts} companies={companies} householdId={householdId} {...(editor.sourceKind === 'participant' && participantUserId !== undefined ? { participantUserId } : {})} sourceKind={editor.sourceKind} {...(editor.source === undefined ? {} : { source: editor.source })} onSaved={() => { setEditor(null); onChanged(); }} />
      </IncomeSourceDialog>}
      {confirmationDialog}
    </div>
  );
}
