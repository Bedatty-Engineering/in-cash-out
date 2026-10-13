'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

import { TransactionForm } from '../../../components/transaction-form';
import { InlineCategoryManager } from '../../../components/inline-category-manager';
import { RefreshButton, useCurrentHouseholdId, useRegisterRefreshHandler } from '../../../components/app-shell';
import { useLanguage } from '../../../components/language-provider';
import { createIdempotencyKey } from '../../../lib/idempotency-key';
import { localizedMutationError } from '../../../lib/api-error';
import { LoadingIndicator } from '../../../components/loading-indicator';
import { AppDialog } from '../../../components/app-dialog';
import { TransactionRowActions, type TransactionAction } from '../../../components/transaction-row-actions';
import { MoneyInput } from '../../../components/money-input';
import { createLatestRequest, loadDashboardReferences, type AccountReferenceOption } from '../dashboard/page';
import { TransactionWorkspaceNav } from '../../../components/app-shell';
import { useAppConfirmation } from '../../../components/confirmation-dialog';
import { eligibleSettlementAccounts, requiresSettlementAccount } from '../../../lib/transaction-settlement';

interface Transaction {
  readonly accountId: string | null;
  readonly amountCents: number;
  readonly categoryId: string | null;
  readonly competence: string;
  readonly description: string;
  readonly dueDate: string | null;
  readonly id: string;
  readonly note: string | null;
  readonly paymentMethod: string | null;
  readonly responsibleParty: string;
  readonly settledAt: string | null;
  readonly source: 'manual' | 'recurrence' | 'installment';
  readonly status: string;
  readonly type: string;
}

interface ReferenceResource {
  readonly id: string;
  readonly name: string;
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

function formatDate(date: string | null, language: 'en' | 'pt-BR'): string {
  if (date === null) return '—';
  return new Intl.DateTimeFormat(language === 'pt-BR' ? 'pt-BR' : 'en-BR', { dateStyle: 'medium', timeZone: 'UTC' }).format(new Date(`${date}T00:00:00.000Z`));
}

export function readTransactionUrlFilters(search: string) {
  const parameters = new URLSearchParams(search);
  const competence = parameters.get('competence');
  const responsibleParty = parameters.get('responsibleParty');
  const accountId = parameters.get('accountId');
  const categoryId = parameters.get('categoryId');
  const status = parameters.get('status');
  const paymentMethod = parameters.get('paymentMethod');
  const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
  return {
    competence: competence !== null && /^\d{4}-(0[1-9]|1[0-2])$/.test(competence) ? competence : currentCompetence(),
    status: status !== null && ['planned', 'pending', 'paid', 'cancelled'].includes(status) ? status : '',
    paymentMethod: paymentMethod !== null && ['pix', 'food_benefit_card', 'credit_card', 'other'].includes(paymentMethod) ? paymentMethod : '',
    responsibleParty: responsibleParty === 'he' || responsibleParty === 'she' || responsibleParty === 'shared' ? responsibleParty : '',
    accountId: accountId !== null && uuid.test(accountId) ? accountId : '',
    categoryId: categoryId !== null && uuid.test(categoryId) ? categoryId : '',
  };
}

type OptionalFilterKey = 'status' | 'paymentMethod' | 'responsibleParty' | 'accountId' | 'categoryId';
const optionalFilterKeys: readonly OptionalFilterKey[] = ['status', 'paymentMethod', 'responsibleParty', 'accountId', 'categoryId'];

interface TransactionFilters {
  readonly householdId: string;
  readonly competence: string;
  readonly status: string;
  readonly paymentMethod: string;
  readonly responsibleParty: string;
  readonly accountId: string;
  readonly categoryId: string;
}

export function transactionQuery(filters: TransactionFilters, page: number): URLSearchParams {
  return new URLSearchParams({ householdId: filters.householdId, competence: filters.competence,
    ...Object.fromEntries(Object.entries(filters).filter(([key, value]) => key !== 'householdId' && key !== 'competence' && value !== '')),
    limit: '51', offset: String(page * 50) });
}

export function transactionPageResult<T>(rows: readonly T[], page: number) {
  const visible = rows.slice(0, 50);
  return { rows: visible, hasNext: rows.length > 50, start: visible.length === 0 ? 0 : page * 50 + 1, end: page * 50 + visible.length };
}

export default function TransactionsPage() {
  const { language, t } = useLanguage();
  const { requestConfirmation, confirmationDialog } = useAppConfirmation();
  const householdId = useCurrentHouseholdId();
  const [transactions, setTransactions] = useState<readonly Transaction[]>([]);
  const [filteredTotalAmountCents, setFilteredTotalAmountCents] = useState(0);
  const [accounts, setAccounts] = useState<readonly AccountReferenceOption[]>([]);
  const [categories, setCategories] = useState<readonly ReferenceResource[]>([]);
  const [competence, setCompetence] = useState(currentCompetence);
  const [status, setStatus] = useState('');
  const [paymentMethod, setPaymentMethod] = useState('');
  const [responsibleParty, setResponsibleParty] = useState('');
  const [accountId, setAccountId] = useState('');
  const [categoryId, setCategoryId] = useState('');
  const [activeFilters, setActiveFilters] = useState<readonly OptionalFilterKey[]>([]);
  const filterPicker = useRef<HTMLDetailsElement>(null);
  const [urlReady, setUrlReady] = useState(false);
  const [showForm, setShowForm] = useState(false);
  const [editingAmount, setEditingAmount] = useState<Transaction | null>(null);
  const [settlingTransaction, setSettlingTransaction] = useState<Transaction | null>(null);
  const [settlementAccountId, setSettlementAccountId] = useState('');
  const [settlementError, setSettlementError] = useState<string | null>(null);
  const [savingSettlement, setSavingSettlement] = useState(false);
  const [amountDraft, setAmountDraft] = useState<number | undefined>(undefined);
  const [savingAmount, setSavingAmount] = useState(false);
  const [amountError, setAmountError] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [page, setPage] = useState(0);
  const [hasNext, setHasNext] = useState(false);
  const requests = useRef(createLatestRequest());

  async function refreshCategories() {
    if (householdId === undefined) return;
    const response = await fetch(`/api/v1/categories?householdId=${encodeURIComponent(householdId)}&limit=100`, { cache: 'no-store' }).catch(() => undefined);
    if (response?.ok) setCategories(await response.json() as readonly ReferenceResource[]);
    else setError(t('Categories could not be loaded. Try again.'));
  }

  function changeFilter(setter: (value: string) => void, value: string) {
    setPage(0);
    setter(value);
  }

  useEffect(() => {
    const initial = readTransactionUrlFilters(window.location.search);
    setCompetence(initial.competence);
    setStatus(initial.status);
    setPaymentMethod(initial.paymentMethod);
    setResponsibleParty(initial.responsibleParty);
    setAccountId(initial.accountId);
    setCategoryId(initial.categoryId);
    setActiveFilters(optionalFilterKeys.filter((key) => initial[key] !== ''));
    setUrlReady(true);
  }, []);

  useEffect(() => {
    function closePicker(event: PointerEvent | KeyboardEvent) {
      if (event instanceof KeyboardEvent && event.key !== 'Escape') return;
      if (event instanceof PointerEvent && filterPicker.current?.contains(event.target as Node)) return;
      filterPicker.current?.removeAttribute('open');
    }
    document.addEventListener('pointerdown', closePicker);
    document.addEventListener('keydown', closePicker);
    return () => {
      document.removeEventListener('pointerdown', closePicker);
      document.removeEventListener('keydown', closePicker);
    };
  }, []);

  useEffect(() => {
    if (householdId === undefined) return;
    let active = true;
    void loadDashboardReferences(householdId).then((result) => {
      if (active) { setAccounts(result.accounts); setCategories(result.categories); }
    }).catch(() => { if (active) setError(t('Transactions could not be loaded. Try again.')); });
    return () => { active = false; };
  }, [householdId, t]);

  const loadTransactions = useCallback(async () => {
    if (householdId === undefined || !urlReady) return;
    const request = requests.current.begin();
    setLoading(true);
    setError(null);
    const query = transactionQuery({ householdId, competence, status, paymentMethod, responsibleParty, accountId, categoryId }, page);
    try {
      const response = await fetch(`/api/v1/transactions?${query.toString()}`, { cache: 'no-store' });
      if (!response.ok) throw new Error('Load failed');
      const result = transactionPageResult(await response.json() as readonly Transaction[], page);
      const totalAmountCents = Number(response.headers.get('x-total-amount-cents'));
      if (requests.current.isCurrent(request)) {
        setTransactions(result.rows);
        setHasNext(result.hasNext);
        setFilteredTotalAmountCents(Number.isSafeInteger(totalAmountCents) && totalAmountCents >= 0 ? totalAmountCents : result.rows.reduce((total, row) => total + row.amountCents, 0));
      }
    } catch {
      if (requests.current.isCurrent(request)) setError(t('Transactions could not be loaded. Try again.'));
    } finally {
      if (requests.current.isCurrent(request)) setLoading(false);
    }
  }, [accountId, categoryId, competence, householdId, page, paymentMethod, responsibleParty, status, t, urlReady]);

  useRegisterRefreshHandler(useCallback(async () => {
    if (householdId !== undefined) {
      const references = await loadDashboardReferences(householdId).catch(() => null);
      if (references !== null) { setAccounts(references.accounts); setCategories(references.categories); }
    }
    await loadTransactions();
  }, [householdId, loadTransactions]));

  useEffect(() => { void loadTransactions(); return () => requests.current.invalidate(); }, [loadTransactions]);

  const accountNames = useMemo(() => new Map(accounts.map((account) => [account.id, account.name])), [accounts]);
  const categoryNames = useMemo(() => new Map(categories.map((category) => [category.id, category.name])), [categories]);

  function addFilter(key: OptionalFilterKey) {
    setActiveFilters((current) => current.includes(key) ? current : [...current, key]);
    filterPicker.current?.removeAttribute('open');
  }

  function removeFilter(key: OptionalFilterKey) {
    setActiveFilters((current) => current.filter((candidate) => candidate !== key));
    const setters: Record<OptionalFilterKey, (value: string) => void> = {
      status: setStatus,
      paymentMethod: setPaymentMethod,
      responsibleParty: setResponsibleParty,
      accountId: setAccountId,
      categoryId: setCategoryId,
    };
    changeFilter(setters[key], '');
  }

  function renderFilter(key: OptionalFilterKey) {
    const label = key === 'paymentMethod' ? t('Payment method') : key === 'responsibleParty' ? t('Responsible party') : t(key === 'accountId' ? 'Account' : key === 'categoryId' ? 'Category' : 'Status');
    const value = key === 'status' ? status : key === 'paymentMethod' ? paymentMethod : key === 'responsibleParty' ? responsibleParty : key === 'accountId' ? accountId : categoryId;
    const setter = key === 'status' ? setStatus : key === 'paymentMethod' ? setPaymentMethod : key === 'responsibleParty' ? setResponsibleParty : key === 'accountId' ? setAccountId : setCategoryId;
    const options = key === 'status'
      ? [['', t('All statuses')], ['planned', t('Planned')], ['pending', t('Pending')], ['paid', t('Paid')], ['cancelled', t('Cancelled')]]
      : key === 'paymentMethod'
        ? [['', t('All methods')], ['pix', 'Pix'], ['food_benefit_card', t('Food benefit card')], ['credit_card', t('Credit card')], ['other', t('Other')]]
        : key === 'responsibleParty'
          ? [['', t('All responsible parties')], ['he', t('He')], ['she', t('She')], ['shared', t('Shared')]]
          : key === 'accountId'
            ? [['', t('All accounts')], ...accounts.map(({ id, name }) => [id, name])]
            : [['', t('All categories')], ...categories.map(({ id, name }) => [id, name])];
    return <div className="active-filter-control" key={key}>
      <div className="active-filter-heading"><label htmlFor={`transaction-filter-${key}`}>{label}</label><button aria-label={`${t('Remove filter')}: ${label}`} className="filter-remove-button" onClick={() => removeFilter(key)} type="button">×</button></div>
      <select aria-label={`${label} filter`} id={`transaction-filter-${key}`} onChange={(event) => changeFilter(setter, event.currentTarget.value)} value={value}>{options.map(([optionValue, text]) => <option key={optionValue} value={optionValue}>{text}</option>)}</select>
    </div>;
  }

  async function changeState(transaction: Transaction, action: Exclude<TransactionAction, 'edit-amount'>, chosenAccountId?: string) {
    if (householdId === undefined) return;
    if (action === 'unsettle' && !await requestConfirmation({
      title: t('Undo this payment?'),
      message: t('This will return the transaction to pending and reverse its account balance entry. The transaction history will be kept.'),
      confirmLabel: t('Undo payment'),
      cancelLabel: t('Keep as paid'),
      tone: 'primary',
    })) return;
    if (action === 'settle') {
      if (chosenAccountId === undefined && requiresSettlementAccount(transaction, accounts)) {
        const choices = eligibleSettlementAccounts(transaction, accounts);
        setSettlementError(null);
        setSettlementAccountId(choices[0]?.id ?? '');
        setSettlingTransaction(transaction);
        return;
      }
      if (chosenAccountId === undefined && transaction.accountId === null) {
        setError(t('Confirm the account opening balance and date in Accounts before marking this item paid.'));
        return;
      }
    }
    if (action === 'delete' && !await requestConfirmation({ title: t('Remove transaction?'), message: t('Remove this transaction from the active list?'), confirmLabel: t('Remove'), cancelLabel: t('Cancel'), tone: 'danger' })) return;
    const endpoint = action === 'delete'
      ? `/api/v1/transactions/${transaction.id}?householdId=${householdId}`
      : `/api/v1/transactions/${transaction.id}/${action}?householdId=${householdId}`;
    if (action === 'settle' || action === 'unsettle') setSavingSettlement(true);
    try {
      const response = await fetch(endpoint, {
        method: action === 'delete' ? 'DELETE' : 'POST',
        headers: {
          ...(action === 'settle' ? { 'content-type': 'application/json' } : {}),
          'idempotency-key': createIdempotencyKey(),
        },
        ...(action === 'settle' ? { body: JSON.stringify({ settledAt: new Date().toISOString(), accountId: chosenAccountId ?? transaction.accountId }) } : {}),
      });
      if (!response.ok) {
        const message = await localizedMutationError(response, t, 'The transaction could not be updated. Try again.');
        if (action === 'settle' && settlingTransaction?.id === transaction.id) setSettlementError(message);
        else setError(message);
        return;
      }
      setError(null);
      setSettlingTransaction(null);
      setSettlementError(null);
      await loadTransactions();
    } catch {
      const message = t('The transaction could not be updated. Try again.');
      if (action === 'settle' && settlingTransaction?.id === transaction.id) setSettlementError(message);
      else setError(message);
    } finally {
      if (action === 'settle' || action === 'unsettle') setSavingSettlement(false);
    }
  }

  async function saveGeneratedAmount(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (householdId === undefined || editingAmount === null || amountDraft === undefined || amountDraft <= 0) {
      setAmountError(t('Enter an amount greater than zero with no more than two decimal places.'));
      return;
    }
    setSavingAmount(true);
    setAmountError(null);
    try {
      const response = await fetch(`/api/v1/transactions/${editingAmount.id}?householdId=${encodeURIComponent(householdId)}`, {
        method: 'PATCH',
        headers: { 'content-type': 'application/json', 'idempotency-key': createIdempotencyKey() },
        body: JSON.stringify({ amountCents: amountDraft }),
      });
      if (!response.ok) {
        setAmountError(await localizedMutationError(response, t, 'The transaction could not be updated. Try again.'));
        return;
      }
      setEditingAmount(null);
      setAmountDraft(undefined);
      await loadTransactions();
    } catch {
      setAmountError(t('The transaction could not be updated. Try again.'));
    } finally {
      setSavingAmount(false);
    }
  }

  if (householdId === undefined) return <main className="content"><LoadingIndicator label={t('Loading transactions…')} size="section" /></main>;

  return (
    <>
    <main className="content">
      <div className="page-heading transaction-heading">
        <div>
          <p className="panel-kicker">{t('Your shared ledger')}</p>
          <h1>{t('Transactions')}</h1>
          <p className="muted-copy">{t('Keep everyday income and expenses in one place.')}</p>
        </div>
      </div>
      <TransactionWorkspaceNav pathname="/transactions" />

      {showForm ? <AppDialog onClose={() => setShowForm(false)} title={t('New transaction')} titleId="new-transaction-title">
        <p className="app-modal-copy">{t('Amounts are positive; type describes income or expense.')}</p>
        <TransactionForm accounts={accounts} categories={categories} competence={currentCompetence()} householdId={householdId} onSaved={() => { setShowForm(false); void loadTransactions(); }} />
      </AppDialog> : null}
      {editingAmount === null ? null : <AppDialog onClose={() => { if (!savingAmount) { setEditingAmount(null); setAmountError(null); } }} title={t('Edit amount')} titleId="edit-transaction-amount-title">
        <p className="app-modal-copy">{t('Only the amount can be changed for transactions created by recurrences or installments.')}</p>
        <form className="transaction-form" onSubmit={(event) => void saveGeneratedAmount(event)}>
          <label>{t('Amount (BRL)')}<MoneyInput aria-label={t('Amount (BRL)')} defaultAmountCents={editingAmount.amountCents} name="amount" onAmountCentsChange={setAmountDraft} required /></label>
          {amountError === null ? null : <p className="form-error" role="alert">{amountError}</p>}
          <div className="form-actions"><button className="button button-primary" disabled={savingAmount} type="submit">{savingAmount ? t('Saving…') : t('Save changes')}</button></div>
        </form>
      </AppDialog>}
      {settlingTransaction === null ? null : <AppDialog onClose={() => { if (!savingSettlement) { setSettlingTransaction(null); setSettlementError(null); } }} title={t('Settle transaction')} titleId="settle-transaction-title">
        <p className="app-modal-copy">{t('Choose the account that will record this payment.')}</p>
        {eligibleSettlementAccounts(settlingTransaction, accounts).length === 0 ? <div className="form-error" role="alert">
          <p>{t('No active account with a confirmed opening balance and compatible class is available.')}</p>
          <a href="/accounts">{t('Review accounts')}</a>
        </div> : <form className="transaction-form" onSubmit={(event) => {
          event.preventDefault();
          if (!savingSettlement && settlementAccountId !== '') void changeState(settlingTransaction, 'settle', settlementAccountId);
        }}>
          <label>{t('Account')}<select required value={settlementAccountId} onChange={(event) => setSettlementAccountId(event.currentTarget.value)}>
            {eligibleSettlementAccounts(settlingTransaction, accounts).map((account) => <option key={account.id} value={account.id}>{account.name}</option>)}
          </select></label>
          {settlementError === null ? null : <p className="form-error" role="alert">{settlementError}</p>}
          <div className="form-actions"><button className="button button-success" disabled={savingSettlement || settlementAccountId === ''} type="submit">{savingSettlement ? t('Saving…') : t('Settle')}</button></div>
        </form>}
      </AppDialog>}

      <section className="ledger-section" aria-labelledby="ledger-title">
        <div className="ledger-toolbar">
          <div><h2 id="ledger-title">{t('Household activity')}</h2><p>{t('Showing recorded transactions for one accounting period.')}</p></div>
          <div className="transaction-total-summary" aria-live="polite"><span>{t('Stipulated total in this view')}</span><strong>{loading ? '…' : formatMoney(filteredTotalAmountCents, language)}</strong></div>
          <div className="account-list-actions"><RefreshButton disabled={loading} /><button className="button button-primary" onClick={() => setShowForm(true)} type="button">{t('Add transaction')}</button></div>
        </div>
        <div className="transaction-filter-actions">
          <label className="transaction-period-filter">{t('Period')}<input aria-label={t('Accounting period')} className="transaction-period-input" onChange={(event) => changeFilter(setCompetence, event.currentTarget.value)} type="month" value={competence} /></label>
          <details className="filter-picker" ref={filterPicker}>
            <summary className="button button-secondary">{t('Add filter')} <span aria-hidden="true">⌄</span></summary>
            <div className="filter-picker-menu" role="group" aria-label={t('Choose filters to show')}>
              {optionalFilterKeys.filter((key) => !activeFilters.includes(key)).map((key) => <button key={key} onClick={() => addFilter(key)} type="button">{t(key === 'paymentMethod' ? 'Payment method' : key === 'responsibleParty' ? 'Responsible party' : key === 'accountId' ? 'Account' : key === 'categoryId' ? 'Category' : 'Status')}</button>)}
              {activeFilters.length === optionalFilterKeys.length ? <span>{t('All filters are visible.')}</span> : null}
              <InlineCategoryManager categories={categories} householdId={householdId} onChanged={() => void refreshCategories()} />
            </div>
          </details>
        </div>
        {activeFilters.length > 0 ? <div className="transaction-active-filter-panel"><div className="active-filter-list" aria-label={t('Selected filters')}>
          {activeFilters.map(renderFilter)}
        </div></div> : null}
        {error === null ? null : <p className="form-error" role="alert">{error}</p>}
        {status === 'paid' ? <p className="muted-copy">{t('Showing paid transactions that match the annual flow filters.')}</p> : null}
        {loading ? <LoadingIndicator label={t('Loading transactions…')} size="section" /> : transactions.length === 0 ? (
          <div className="empty-state"><span className="empty-mark" aria-hidden="true">＋</span><h3>{t('No transactions in this view')}</h3><p>{t('Add an income or expense, or choose a different period.')}</p></div>
        ) : (
          <div className="table-wrap">
            <table className="ledger-table">
              <thead><tr><th scope="col">{t('Description')}</th><th scope="col">{t('Due date')}</th><th scope="col">{t('Category')}</th><th scope="col">{t('Responsible')}</th><th scope="col">{t('Amount')}</th><th scope="col">{t('Status')}</th><th scope="col"><span className="visually-hidden">{t('Actions')}</span></th></tr></thead>
              <tbody>{transactions.map((transaction) => (
                <tr key={transaction.id}>
                  <th className="transaction-name" scope="row"><span>{transaction.description}</span><small>{transaction.type === 'income' ? t('Income') : transaction.type === 'transfer' ? t('Pix outflow · excluded from ordinary totals') : t('Expense')}{transaction.paymentMethod === null ? '' : ` · ${transaction.paymentMethod === 'pix' ? 'Pix' : transaction.paymentMethod === 'food_benefit_card' ? t('Food benefit card') : transaction.paymentMethod === 'credit_card' ? t('Credit card') : t('Other method')}`}{transaction.accountId === null ? '' : ` · ${accountNames.get(transaction.accountId) ?? t('Account')}`}</small></th>
                  <td data-label={t('Due date')}>{formatDate(transaction.dueDate, language)}</td>
                  <td data-label={t('Category')}>{transaction.categoryId === null ? '—' : categoryNames.get(transaction.categoryId) ?? t('Category')}</td>
                  <td data-label={t('Responsible')}>{transaction.responsibleParty === 'he' ? t('He') : transaction.responsibleParty === 'she' ? t('She') : t('Shared')}</td>
                  <td className="amount-cell" data-label={t('Amount')}>{formatMoney(transaction.amountCents, language)}</td>
                  <td data-label={t('Status')}><span className={`status-pill status-${transaction.status}`}>{t(transaction.status)}</span></td>
                  <td className="transaction-row-actions-cell"><TransactionRowActions onAction={(action) => {
                    if (action === 'edit-amount') { setAmountDraft(transaction.amountCents); setAmountError(null); setEditingAmount(transaction); }
                    else void changeState(transaction, action);
                  }} source={transaction.source ?? 'manual'} status={transaction.status} /></td>
                </tr>
              ))}</tbody>
            </table>
          </div>
        )}
        {!loading && error === null ? <nav aria-label={t('Transaction pages')} className="transaction-pagination"><p>{t('Showing transactions')} {transactions.length === 0 ? 0 : page * 50 + 1} {t('to')} {page * 50 + transactions.length}</p><button className="button button-secondary" disabled={page === 0} onClick={() => setPage((value) => value - 1)} type="button">{t('Previous page')}</button><button className="button button-secondary" disabled={!hasNext} onClick={() => setPage((value) => value + 1)} type="button">{t('Next page')}</button></nav> : null}
      </section>
    </main>
    {confirmationDialog}
    </>
  );
}
