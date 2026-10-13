'use client';

import { useCallback, useEffect, useState, type FormEvent } from 'react';

import { createIdempotencyKey } from '../lib/idempotency-key';
import { LoadingIndicator } from './loading-indicator';
import { useLanguage } from './language-provider';
import { MoneyInput } from './money-input';
import { formatCurrency } from '../lib/language';
import { AppDialog } from './app-dialog';
import { ActionMenu } from './action-menu';
import { RefreshButton, useRegisterRefreshHandler } from './app-shell';

interface Account {
  readonly id: string;
  readonly name: string;
  readonly active: boolean;
  readonly balanceClass?: 'asset' | 'credit_card_liability' | null;
  readonly opening?: { readonly asOfDate: string } | null;
}

interface Repayment {
  readonly id: string;
  readonly amountCents: number;
  readonly paidAt: string;
  readonly destinationAccountId: string;
  readonly destinationAccountName: string;
  readonly status: 'paid' | 'reversed';
  readonly accountImpactCents: number;
  readonly reversalReason: string | null;
}

interface FundPixAdvance {
  readonly id: string;
  readonly description: string;
  readonly counterpartyName: string;
  readonly principalCents: number;
  readonly outstandingCents: number;
  readonly advanceDate: string;
  readonly dueDate: string | null;
  readonly status: 'open' | 'partially_repaid' | 'repaid' | 'overdue' | 'cancelled';
  readonly sourceAccountId: string;
  readonly sourceAccountName: string;
  readonly accountImpactCents: number;
  readonly repayments: readonly Repayment[];
}

interface FundPixResponse {
  readonly totalOutstandingCents: number;
  readonly items: readonly FundPixAdvance[];
  readonly nextCursor: { readonly createdAt: string; readonly id: string } | null;
}

interface AuditEvent {
  readonly id: string;
  readonly action: string;
  readonly created_at: string;
  readonly previous_state: unknown;
  readonly subsequent_state: unknown;
}

function todayInBrazil(): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo' }).format(new Date());
}

export function eligibleFundPixAccounts<T extends Account>(accounts: readonly T[]): readonly T[] {
  return accounts.filter((account) => account.active && account.balanceClass === 'asset');
}

export function eligibleFundPixAdvanceAccounts<T extends Account>(accounts: readonly T[]): readonly T[] {
  return accounts.filter((account) => account.active && account.balanceClass === 'asset');
}

export function parseFundPixCents(value: string): number | undefined {
  if (!/^\d+(?:\.\d{1,2})?$/.test(value.trim())) return undefined;
  const [whole, fraction = ''] = value.trim().split('.');
  const cents = Number(whole) * 100 + Number(fraction.padEnd(2, '0'));
  return Number.isSafeInteger(cents) && cents > 0 ? cents : undefined;
}

export function buildFundPixCancelPayload(householdId: string, reason: string): { readonly householdId: string; readonly reason: string } | undefined {
  const normalizedReason = reason.trim();
  return normalizedReason.length === 0 ? undefined : { householdId, reason: normalizedReason };
}

function auditSummary(event: AuditEvent): string {
  const state = event.subsequent_state as { status?: string; reversal_reason?: string } | null;
  return state?.reversal_reason ? `${state.status ?? event.action.toLowerCase()}: ${state.reversal_reason}` : state?.status ?? event.action.toLowerCase();
}

interface FundPixAdvanceFormProps {
  readonly accounts: readonly Account[];
  readonly busy: boolean;
  readonly onSubmit: (event: FormEvent<HTMLFormElement>) => void;
  readonly initial?: FundPixAdvance;
}

export function FundPixAdvanceForm({ accounts, busy, onSubmit, initial }: FundPixAdvanceFormProps) {
  const { t } = useLanguage();
  const [advanceDate, setAdvanceDate] = useState(initial?.advanceDate ?? todayInBrazil());
  const [hasDueDate, setHasDueDate] = useState(initial?.dueDate !== null && initial?.dueDate !== undefined);
  const availableAccounts = eligibleFundPixAdvanceAccounts(accounts);

  return (
    <>
      <p className="app-modal-copy">{t('Record money already advanced to a counterparty.')}</p>
      <form className="resource-form" onSubmit={onSubmit}>
        <label>{t('Description')}<input autoComplete="off" defaultValue={initial?.description} maxLength={160} name="description" required /></label>
        <label>{t('Counterparty name')}<input autoComplete="off" defaultValue={initial?.counterpartyName} maxLength={120} name="counterpartyName" required /></label>
        <label>{t('Principal (BRL)')}<MoneyInput {...(initial === undefined ? {} : { defaultAmountCents: initial.principalCents })} name="principal" required /></label>
        <div className="form-pair"><label>{t('Advance date')}<input value={advanceDate} onChange={(event) => setAdvanceDate(event.target.value)} name="advanceDate" type="date" required /></label><div className="fund-pix-due-date"><label>{t('Due date')}<input defaultValue={initial?.dueDate ?? todayInBrazil()} name="dueDate" type="date" disabled={!hasDueDate} required={hasDueDate} /></label><label className="fund-pix-checkbox"><input checked={!hasDueDate} name="noDueDate" onChange={(event) => setHasDueDate(!event.target.checked)} type="checkbox" />{t('No due date set')}</label></div></div>
        <label>{t('Source financial account')}<select defaultValue={initial?.sourceAccountId ?? ''} name="sourceAccountId" required><option value="">{t('Choose an account')}</option>{availableAccounts.map((account) => <option key={account.id} value={account.id}>{account.name}</option>)}</select></label>
        {availableAccounts.length === 0 ? <p className="fund-pix-form-note">{t('Add an active asset account before recording an advance.')}</p> : null}
        <p className="fund-pix-form-note">{t('If the advance date is on or before the account opening snapshot, the loan is saved without changing the account balance because the snapshot already includes earlier activity.')}</p>
        <p className="fund-pix-form-note">{t('An advance is recorded as a receivable, not as an expense.')}</p>
        <button aria-busy={busy} className="button button-primary" disabled={busy || availableAccounts.length === 0} type="submit">{busy ? t('Saving…') : t('Save record')}</button>
      </form>
    </>
  );
}

function FundPixRepaymentForm({ accounts, busy, onSubmit }: FundPixAdvanceFormProps) {
  const { t } = useLanguage();
  const [paidAt, setPaidAt] = useState(todayInBrazil());
  const availableAccounts = eligibleFundPixAccounts(accounts);
  return <form className="fund-pix-action-form" onSubmit={onSubmit}>
    <label>{t('Amount received (BRL)')}<MoneyInput name="amount" required /></label>
    <div className="form-pair"><label>{t('Received date')}<input value={paidAt} onChange={(event) => setPaidAt(event.target.value)} name="paidAt" type="date" required /></label><label>{t('Destination financial account')}<select defaultValue="" name="destinationAccountId" required><option value="">{t('Choose an account')}</option>{availableAccounts.map((account) => <option key={account.id} value={account.id}>{account.name}</option>)}</select></label></div>
    {availableAccounts.length === 0 ? <p className="fund-pix-form-note">{t('Add an active asset account before recording a repayment.')}</p> : null}
    <p className="fund-pix-form-note">{t('If the repayment date is on or before the account opening snapshot, it is saved without changing the account balance because the snapshot already includes that date.')}</p>
    <p className="fund-pix-form-note">{t('Only record a repayment after the money has been received. Repayments cannot exceed the outstanding principal.')}</p>
    <button className="button button-secondary" disabled={busy || availableAccounts.length === 0} type="submit">{busy ? t('Saving…') : t('Record received repayment')}</button>
  </form>;
}

export function FundPixManager({ householdId }: { readonly householdId: string }) {
  const { language, t } = useLanguage();
  const [accounts, setAccounts] = useState<readonly Account[]>([]);
  const [items, setItems] = useState<readonly FundPixAdvance[]>([]);
  const [totalOutstandingCents, setTotalOutstandingCents] = useState(0);
  const [nextCursor, setNextCursor] = useState<FundPixResponse['nextCursor']>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [actionAdvanceId, setActionAdvanceId] = useState<string | null>(null);
  const [auditByAdvance, setAuditByAdvance] = useState<Readonly<Record<string, readonly AuditEvent[]>>>({});
  const [auditCursorByAdvance, setAuditCursorByAdvance] = useState<Readonly<Record<string, { readonly createdAt: string; readonly id: string } | null>>>({});
  const [auditLoadingId, setAuditLoadingId] = useState<string | null>(null);
  const [advanceDialogOpen, setAdvanceDialogOpen] = useState(false);
  const [editingAdvance, setEditingAdvance] = useState<FundPixAdvance | null>(null);

  const load = useCallback(async (append = false, cursor?: FundPixResponse['nextCursor']) => {
    setLoading(true);
    try {
      const query = new URLSearchParams({ householdId, limit: '50' });
      if (append && cursor !== null && cursor !== undefined) {
        query.set('cursorCreatedAt', cursor.createdAt);
        query.set('cursorId', cursor.id);
      }
      const [fundPixResponse, accountsResponse] = await Promise.all([
        fetch(`/api/v1/fund-pix?${query.toString()}`, { cache: 'no-store' }),
        fetch(`/api/v1/accounts?householdId=${encodeURIComponent(householdId)}&limit=100`, { cache: 'no-store' }),
      ]);
      if (!fundPixResponse.ok || !accountsResponse.ok) throw new Error('Loans and repayments could not be loaded. Check access and try again.');
      const response = await fundPixResponse.json() as FundPixResponse;
      setItems((current) => {
        if (!append) return response.items;
        const existing = new Set(current.map((item) => item.id));
        return [...current, ...response.items.filter((item) => !existing.has(item.id))];
      });
      setTotalOutstandingCents(response.totalOutstandingCents);
      setNextCursor(response.nextCursor);
      setAccounts((await accountsResponse.json() as readonly Account[]).filter((account) => account.active));
      setError(null);
    } catch (cause: unknown) {
      setError(cause instanceof Error ? cause.message : 'Loans and repayments could not be loaded. Check your connection and try again.');
    } finally {
      setLoading(false);
    }
  }, [householdId]);

  useRegisterRefreshHandler(load);
  useEffect(() => { void load(); }, [load]);

  async function submitAdvance(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const formElement = event.currentTarget;
    const form = new FormData(formElement);
    const principalCents = parseFundPixCents(String(form.get('principal') ?? ''));
    if (principalCents === undefined) {
      setError('Enter a principal greater than zero with no more than two decimal places.');
      return;
    }
    setError(null);
    setMessage(null);
    setBusy(true);
    try {
      const response = await fetch('/api/v1/fund-pix', {
        method: 'POST', headers: { 'content-type': 'application/json', 'idempotency-key': createIdempotencyKey() },
        body: JSON.stringify({ householdId, description: String(form.get('description') ?? '').trim(), counterpartyName: String(form.get('counterpartyName') ?? '').trim(), principalCents, advanceDate: form.get('advanceDate'), dueDate: form.get('noDueDate') === 'on' ? null : form.get('dueDate'), sourceAccountId: form.get('sourceAccountId') }),
      });
      if (!response.ok) throw new Error(response.status === 400 ? 'Choose an active asset account.' : 'The advance could not be saved.');
      formElement.reset();
      setMessage('Record saved.');
      setAdvanceDialogOpen(false);
      await load();
    } catch (cause: unknown) {
      setError(cause instanceof Error ? cause.message : 'The advance could not be saved. Check your connection and try again.');
    } finally {
      setBusy(false);
    }
  }

  async function submitAdvanceEdit(event: FormEvent<HTMLFormElement>, advance: FundPixAdvance) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const principalCents = parseFundPixCents(String(form.get('principal') ?? ''));
    if (principalCents === undefined) { setError('Enter a principal greater than zero with no more than two decimal places.'); return; }
    setError(null); setMessage(null); setBusy(true);
    try {
      const response = await fetch(`/api/v1/fund-pix/${advance.id}`, {
        method: 'PATCH', headers: { 'content-type': 'application/json', 'idempotency-key': createIdempotencyKey() },
        body: JSON.stringify({ householdId, description: String(form.get('description') ?? '').trim(), counterpartyName: String(form.get('counterpartyName') ?? '').trim(), principalCents, advanceDate: form.get('advanceDate'), dueDate: form.get('noDueDate') === 'on' ? null : form.get('dueDate'), sourceAccountId: form.get('sourceAccountId') }),
      });
      if (!response.ok) throw new Error(response.status === 409 ? 'The loan cannot be edited because its repayments or a closed month would be affected.' : response.status === 400 ? 'Choose an active asset account.' : 'The record could not be updated.');
      setEditingAdvance(null); setMessage('Record updated.'); await load();
    } catch (cause: unknown) {
      setError(cause instanceof Error ? cause.message : 'The record could not be updated. Check your connection and try again.');
    } finally { setBusy(false); }
  }

  async function submitRepayment(event: FormEvent<HTMLFormElement>, advance: FundPixAdvance) {
    event.preventDefault();
    const formElement = event.currentTarget;
    const form = new FormData(formElement);
    const amountCents = parseFundPixCents(String(form.get('amount') ?? ''));
    if (amountCents === undefined) {
      setError('Enter a repayment greater than zero with no more than two decimal places.');
      return;
    }
    setError(null);
    setMessage(null);
    setBusy(true);
    try {
      const response = await fetch(`/api/v1/fund-pix/${advance.id}/repayments`, {
        method: 'POST', headers: { 'content-type': 'application/json', 'idempotency-key': createIdempotencyKey() },
        body: JSON.stringify({ householdId, amountCents, paidAt: form.get('paidAt'), destinationAccountId: form.get('destinationAccountId') }),
      });
      if (!response.ok) throw new Error(response.status === 400 ? 'Check the repayment amount and destination account.' : response.status === 409 ? 'The repayment exceeds the outstanding principal or this receivable has changed.' : 'The repayment could not be saved.');
      formElement.reset();
      setMessage('Repayment recorded.');
      await load();
    } catch (cause: unknown) {
      setError(cause instanceof Error ? cause.message : 'The repayment could not be saved. Check your connection and try again.');
    } finally {
      setBusy(false);
    }
  }

  async function reverseRepayment(advance: FundPixAdvance, repayment: Repayment, reason: string) {
    setError(null);
    setMessage(null);
    setBusy(true);
    try {
      const response = await fetch(`/api/v1/fund-pix/${advance.id}/repayments/${repayment.id}/reverse`, {
        method: 'POST', headers: { 'content-type': 'application/json', 'idempotency-key': createIdempotencyKey() },
        body: JSON.stringify({ householdId, reason }),
      });
      if (!response.ok) throw new Error(response.status === 409 ? 'This repayment has already changed and cannot be reversed.' : 'The repayment could not be reversed.');
      setActionAdvanceId(null);
      setMessage('Repayment reversed.');
      await load();
    } catch (cause: unknown) {
      setError(cause instanceof Error ? cause.message : 'The repayment could not be reversed. Check your connection and try again.');
    } finally {
      setBusy(false);
    }
  }

  async function cancelAdvance(advance: FundPixAdvance, reason: string) {
    const payload = buildFundPixCancelPayload(householdId, reason);
    if (payload === undefined) {
      setError('Enter a reason for cancelling this receivable.');
      return;
    }
    setError(null);
    setMessage(null);
    setBusy(true);
    try {
      const response = await fetch(`/api/v1/fund-pix/${advance.id}/cancel`, {
        method: 'POST', headers: { 'content-type': 'application/json', 'idempotency-key': createIdempotencyKey() },
        body: JSON.stringify(payload),
      });
      if (!response.ok) throw new Error(response.status === 409 ? 'Reverse all repayments before cancelling this receivable.' : 'The receivable could not be cancelled.');
      setMessage('Receivable cancelled.');
      await load();
    } catch (cause: unknown) {
      setError(cause instanceof Error ? cause.message : 'The receivable could not be cancelled. Check your connection and try again.');
    } finally {
      setBusy(false);
    }
  }

  async function permanentlyRemoveAdvance(advance: FundPixAdvance) {
    setError(null);
    setMessage(null);
    setBusy(true);
    try {
      const response = await fetch(`/api/v1/fund-pix/${advance.id}/remove`, {
        method: 'POST', headers: { 'content-type': 'application/json', 'idempotency-key': createIdempotencyKey() },
        body: JSON.stringify({ householdId }),
      });
      if (!response.ok) throw new Error(response.status === 409 ? 'This record affects a closed competence. Reopen it before removing.' : 'The record could not be permanently removed.');
      setActionAdvanceId(null);
      setMessage('The loan record was permanently removed.');
      await load();
    } catch (cause: unknown) {
      setError(cause instanceof Error ? cause.message : 'The record could not be permanently removed. Check your connection and try again.');
    } finally {
      setBusy(false);
    }
  }

  async function loadAudit(advance: FundPixAdvance, append = false) {
    if (!append && auditByAdvance[advance.id] !== undefined) return;
    const cursor = append ? auditCursorByAdvance[advance.id] : null;
    if (append && cursor === null) return;
    setAuditLoadingId(advance.id);
    const query = new URLSearchParams({ householdId, limit: '20' });
    if (cursor !== null && cursor !== undefined) {
      query.set('cursorCreatedAt', cursor.createdAt);
      query.set('cursorId', cursor.id);
    }
    const response = await fetch(`/api/v1/fund-pix/${advance.id}/audit?${query.toString()}`, { cache: 'no-store' }).catch(() => undefined);
    if (response === undefined || !response.ok) {
      setError('Audit history could not be loaded. Try again.');
      setAuditLoadingId(null);
      return;
    }
    const body = await response.json() as { readonly items: readonly AuditEvent[]; readonly nextCursor: { readonly createdAt: string; readonly id: string } | null };
    setAuditByAdvance((current) => {
      const prior = current[advance.id] ?? [];
      const ids = new Set(prior.map((entry) => entry.id));
      return { ...current, [advance.id]: append ? [...prior, ...body.items.filter((entry) => !ids.has(entry.id))] : body.items };
    });
    setAuditCursorByAdvance((current) => ({ ...current, [advance.id]: body.nextCursor }));
    setAuditLoadingId(null);
  }

  function renderAdvance(advance: FundPixAdvance) {
    const canCancel = advance.status !== 'cancelled' && !advance.repayments.some((repayment) => repayment.status === 'paid');
    const canRepay = advance.status === 'open' || advance.status === 'partially_repaid' || advance.status === 'overdue';
    return <li className="fund-pix-advance" key={advance.id}>
      <div className="fund-pix-advance-heading"><div className="resource-row-copy"><strong>{advance.description}</strong><span>{t('With')} {advance.counterpartyName} · {t('Advanced')} {advance.advanceDate} · {t('Due')} {advance.dueDate ?? t('No due date')}</span><span>{t('Source account')}: {advance.sourceAccountName} · {t('Account impact')}: {formatCurrency(advance.accountImpactCents, language)}</span></div><div className="fund-pix-amounts"><strong>{formatCurrency(advance.outstandingCents, language)}</strong><small>{t('of')} {formatCurrency(advance.principalCents, language)} {t('principal')}</small><span className={`status-pill status-${advance.status}`}>{t(advance.status)}</span></div></div>
      {advance.repayments.length === 0 ? <p className="fund-pix-empty-repayments">{t('No repayments recorded.')}</p> : <ol className="fund-pix-repayments" aria-label={`${t('Repayment history for')} ${advance.description}`}>{advance.repayments.map((repayment) => <li key={repayment.id}>
        <div><strong>{formatCurrency(repayment.amountCents, language)}</strong><span>{t(repayment.status === 'paid' ? 'Received' : 'Reversed')} {repayment.paidAt} · {repayment.destinationAccountName}</span><span>{t('Account impact')}: {formatCurrency(repayment.accountImpactCents, language)}</span>{repayment.reversalReason === null ? null : <span>{t('Reversal reason')}: {repayment.reversalReason}</span>}</div>
        {repayment.status === 'paid' ? <ActionMenu><button className="button button-secondary" onClick={() => setActionAdvanceId(actionAdvanceId === `${advance.id}:${repayment.id}` ? null : `${advance.id}:${repayment.id}`)} type="button">{t('Reverse')}</button></ActionMenu> : null}
        {actionAdvanceId === `${advance.id}:${repayment.id}` && repayment.status === 'paid' ? <form className="fund-pix-action-form" onSubmit={(event) => { event.preventDefault(); const reason = String(new FormData(event.currentTarget).get('reason') ?? '').trim(); if (reason) void reverseRepayment(advance, repayment, reason); }}><label>{t('Reason for reversal')}<input maxLength={240} name="reason" required /></label><button className="button button-secondary" disabled={busy} type="submit">{t('Confirm reversal')}</button></form> : null}
      </li>)}</ol>}
      <div className="fund-pix-actions">
        {advance.status !== 'cancelled' ? <button className="button button-secondary" disabled={busy} onClick={() => { setError(null); setEditingAdvance(advance); }} type="button">{t('Edit')}</button> : null}
        {canRepay ? <button className="button button-primary" onClick={() => setActionAdvanceId(actionAdvanceId === `${advance.id}:repayment` ? null : `${advance.id}:repayment`)} type="button">{t('Record repayment')}</button> : null}
        <ActionMenu>
          {canCancel ? <button className="button button-danger" onClick={() => setActionAdvanceId(actionAdvanceId === `${advance.id}:cancel` ? null : `${advance.id}:cancel`)} type="button">{t('Cancel receivable')}</button> : null}
          {!canCancel && advance.status !== 'cancelled' ? <span className="fund-pix-action-note">{t('Reverse all repayments before cancelling.')}</span> : null}
          <button className="button button-danger" disabled={busy} onClick={() => { setError(null); setActionAdvanceId(actionAdvanceId === `${advance.id}:remove` ? null : `${advance.id}:remove`); }} type="button">{t('Remove permanently')}</button>
          <details className="installment-audit" onToggle={(event) => { if (event.currentTarget.open) void loadAudit(advance); }}><summary>{t('Audit history')}</summary><ol>{(auditByAdvance[advance.id] ?? []).map((entry) => <li key={entry.id}><strong>{t(entry.action.toLowerCase())}</strong> · {t(auditSummary(entry))} <time>{new Date(entry.created_at).toLocaleString(language === 'pt-BR' ? 'pt-BR' : 'en-US')}</time></li>)}</ol>{auditCursorByAdvance[advance.id] == null ? null : <button className="text-button" disabled={auditLoadingId === advance.id} onClick={() => void loadAudit(advance, true)} type="button">{auditLoadingId === advance.id ? t('Loading…') : t('Load more events')}</button>}</details>
        </ActionMenu>
      </div>
      {actionAdvanceId === `${advance.id}:remove` ? <div className="fund-pix-action-form" role="group" aria-label={t('Permanently remove record')}>
        <p className="fund-pix-form-note">{t('Permanently deleting this record removes its repayments, loan audit history, and account-ledger entries. Previous monthly-close snapshots remain in revision history. This cannot be undone.')}</p>
        <div className="fund-pix-heading-actions"><button className="button button-danger" disabled={busy} onClick={() => void permanentlyRemoveAdvance(advance)} type="button">{busy ? t('Removing…') : t('Confirm permanent removal')}</button><button className="button button-secondary" disabled={busy} onClick={() => setActionAdvanceId(null)} type="button">{t('Keep record')}</button></div>
      </div> : null}
      {actionAdvanceId === `${advance.id}:cancel` && canCancel ? <form className="fund-pix-action-form" onSubmit={(event) => { event.preventDefault(); const reason = String(new FormData(event.currentTarget).get('reason') ?? ''); void cancelAdvance(advance, reason); }}>
        <label>{t('Reason for cancellation')}<input autoComplete="off" maxLength={240} name="reason" required /></label>
        <button className="button button-danger" disabled={busy} type="submit">{busy ? t('Saving…') : t('Confirm cancellation')}</button>
      </form> : null}
      {actionAdvanceId === `${advance.id}:repayment` && canRepay ? <FundPixRepaymentForm key={advance.id} accounts={accounts} busy={busy} onSubmit={(event) => void submitRepayment(event, advance)} /> : null}
    </li>;
  }

  return (
    <section className="fund-pix-manager" aria-label={t('Loans and repayments')}>
      <section className="fund-pix-total" aria-labelledby="fund-pix-total-title">
        <div>
          <div className="fund-pix-total-heading">
            <span className="fund-pix-summary-help"><button aria-describedby="fund-pix-total-help" aria-label={t('About receivables')} type="button">?</button><span className="fund-pix-summary-tooltip" id="fund-pix-total-help" role="tooltip">{t('Advances and repayments are tracked separately from common income and expenses.')}</span></span>
            <p className="panel-kicker">{t('Counterparty receivables')}</p>
          </div>
          <h2 id="fund-pix-total-title">{t('Outstanding receivables')}</h2><p>{t('Open principal across active loans')}</p>
        </div>
        <strong>{formatCurrency(totalOutstandingCents, language)}</strong>
      </section>

      {error === null ? null : <p className="form-error" role="alert">{t(error)}</p>}
      {message === null ? null : <p className="form-success" role="status">{t(message)}</p>}

      <header className="fund-pix-section-heading">
        <h2 id="fund-pix-history-title">{t('Receivables')}</h2>
        <div className="fund-pix-heading-actions">
          <RefreshButton disabled={loading} />
          <button className="button button-primary" onClick={() => { setError(null); setMessage(null); setAdvanceDialogOpen(true); }} type="button">{t('Add a record')}</button>
        </div>
      </header>
      {loading ? <LoadingIndicator label={t('Loading loans and repayments…')} size="section" /> : null}
      {items.some((advance) => advance.status !== 'cancelled') ? <section className="resource-list fund-pix-history" aria-labelledby="fund-pix-history-title">
        <ul>{items.filter((advance) => advance.status !== 'cancelled').map(renderAdvance)}</ul>{nextCursor === null ? null : <button className="text-button occurrence-history-more" disabled={loading} onClick={() => void load(true, nextCursor)} type="button">{t('Load more receivables')}</button>}
      </section> : null}
      {items.some((advance) => advance.status === 'cancelled') ? <details className="cancelled-receivables"><summary>{t('Cancelled records')} ({items.filter((advance) => advance.status === 'cancelled').length})</summary><section className="resource-list fund-pix-history"><ul>{items.filter((advance) => advance.status === 'cancelled').map(renderAdvance)}</ul></section></details> : null}
      {advanceDialogOpen ? <AppDialog onClose={() => setAdvanceDialogOpen(false)} title={t('Add a record')}>
        <FundPixAdvanceForm accounts={accounts} busy={busy} onSubmit={(event) => void submitAdvance(event)} />
      </AppDialog> : null}
      {editingAdvance ? <AppDialog onClose={() => setEditingAdvance(null)} title={t('Edit record')}>
        <p className="app-modal-copy">{t('The account impact is corrected through audited reversal and replacement entries. Paid repayments stay unchanged.')}</p>
        <FundPixAdvanceForm accounts={accounts} busy={busy} initial={editingAdvance} onSubmit={(event) => void submitAdvanceEdit(event, editingAdvance)} />
      </AppDialog> : null}
    </section>
  );
}
