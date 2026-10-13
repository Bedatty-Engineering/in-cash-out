'use client';

import { useState } from 'react';

import { monthlyCloseDecisionResponseSchema, type MonthlyCloseDecisionInput,
  type MonthlyClosePreviewResponse } from '@in-cash-out/contracts/monthly-close';

import { createIdempotencyKey } from '../lib/idempotency-key';
import { formatCurrency, translate, type AppLanguage } from '../lib/language';
import { useLanguage } from './language-provider';

const accountBlockerLabels = {
  unclassified: 'Account class missing',
  unconfirmed: 'Opening not confirmed',
  opening_after_period: 'Opening is after this month',
  unsupported_class: 'Unsupported account class',
} as const;

const statusLabels = { paid: 'Paid', cancelled: 'Cancelled', planned: 'Planned', pending: 'Pending' } as const;

type DecisionResult = ReturnType<typeof monthlyCloseDecisionResponseSchema.parse>;
type PreviewItem = MonthlyClosePreviewResponse['ordinary']['statuses']['pending']['items'][number];
type PreviewAccount = MonthlyClosePreviewResponse['accounts'][number];

export function MonthlyCloseLoadError({ language, onRetry }: {
  readonly language: AppLanguage;
  readonly onRetry: () => void;
}) {
  return <main className="content">
    <p role="alert">{translate('Monthly close preview could not be loaded. Try again.', language)}</p>
    <button type="button" className="button button-secondary" onClick={onRetry}>{translate('Try again', language)}</button>
  </main>;
}

export function monthlyClosePaymentIssue(item: PreviewItem, account: PreviewAccount | undefined): string | null {
  if (account === undefined || !account.active || account.deleted || account.id !== item.accountId) {
    return 'Choose an active account in Transactions before marking this item paid.';
  }
  const expectedClass = item.type === 'expense' && item.paymentMethod === 'credit_card' ? 'credit_card_liability' : 'asset';
  if (account.balanceClass !== expectedClass) {
    return 'Review the account class and payment method in Accounts and Transactions before marking this item paid.';
  }
  if (account.opening === null) return 'Confirm the account opening balance and date in Accounts before marking this item paid.';
  return null;
}

function brazilToday(now = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo' }).format(now);
}

export function settlementDateToTimestamp(date: string): string {
  // Date-only settlements use a UTC midday sentinel, which preserves the selected Brazil-local date.
  return `${date}T12:00:00.000Z`;
}

export function settlementDateIssue(date: string, openingDate: string, now = new Date()): string | null {
  const timestamp = new Date(settlementDateToTimestamp(date));
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !Number.isFinite(timestamp.getTime()) || timestamp.toISOString().slice(0, 10) !== date) {
    return 'Choose a valid settlement date.';
  }
  if (date <= openingDate) return 'Settlement date must be after the account opening date.';
  if (date > brazilToday(now)) return 'Settlement date cannot be in the future.';
  return null;
}

function PaymentDecision({ item, account, busy, onPay }: {
  readonly item: PreviewItem;
  readonly account: PreviewAccount | undefined;
  readonly busy: boolean;
  readonly onPay: (settledAt: string) => void;
}) {
  const { t } = useLanguage();
  const [error, setError] = useState<string | null>(null);
  const issue = monthlyClosePaymentIssue(item, account);
  if (issue !== null || account?.opening === null || account?.opening === undefined) {
    return <div className="monthly-close-warning"><p>{t(issue ?? 'Confirm the account opening balance and date in Accounts before marking this item paid.')}</p>
      <a href="/transactions">{t('Transactions')}</a> · <a href="/accounts">{t('Accounts')}</a></div>;
  }
  const openingDate = account.opening.asOfDate;
  const earliestDate = new Date(`${openingDate}T12:00:00.000Z`);
  earliestDate.setUTCDate(earliestDate.getUTCDate() + 1);
  return <form onSubmit={(event) => {
    event.preventDefault();
    if (busy) return;
    const control = event.currentTarget.elements.namedItem('settledAt') as HTMLInputElement;
    const validation = settlementDateIssue(control.value, openingDate);
    setError(validation);
    if (validation === null) onPay(settlementDateToTimestamp(control.value));
  }} noValidate>
    <label>{t('Settlement date')}<input name="settledAt" type="date" required
      min={earliestDate.toISOString().slice(0, 10)} max={brazilToday()} disabled={busy}
      onChange={() => setError(null)} /></label>
    <p className="muted-copy">{t('Settlement dates use the Brazil calendar.')} {t('Opening as of')} {openingDate}.</p>
    {error !== null && <p className="form-error" role="alert">{t(error)}</p>}
    <button type="submit" className="button button-primary" disabled={busy}>{t('Mark paid')}</button>
  </form>;
}

export async function submitMonthlyCloseDecision(input: MonthlyCloseDecisionInput,
  fetcher: typeof fetch = fetch): Promise<DecisionResult> {
  const response = await fetcher('/api/v1/monthly-close/decisions', {
    method: 'POST', headers: { 'content-type': 'application/json', 'idempotency-key': createIdempotencyKey() },
    body: JSON.stringify(input),
  });
  if (!response.ok) throw new Error('Monthly close decision failed');
  return monthlyCloseDecisionResponseSchema.parse(await response.json());
}

interface PreviewProps {
  readonly data: MonthlyClosePreviewResponse;
  readonly onDecision?: (input: MonthlyCloseDecisionInput) => void;
  readonly busyId?: string | null;
  readonly decisionError?: string | null;
  readonly result?: DecisionResult | null;
}

export function MonthlyClosePreview({ data, onDecision, busyId = null, decisionError = null, result = null }: PreviewProps) {
  const { language, t } = useLanguage();
  const money = (cents: number) => formatCurrency(cents, language);
  return <main className="content monthly-close-content">
    <div className="page-heading"><div><p className="panel-kicker">{t('Monthly close preview')}</p><h1>{t('Review the month before closing')}</h1><p className="muted-copy">{t('Resolve planned and pending items before closing.')}</p></div></div>
    {decisionError && <p className="form-error" role="alert">{t(decisionError)}</p>}
    {busyId !== null && <p role="status">{t('Saving decision…')}</p>}
    {result && <div className="monthly-close-decision-result" role="status">{result.carryover
      ? <><p>{t('Carried to')} {result.carryover.destinationCompetence}. {t('New linked transaction')}: <code>{result.carryover.childTransactionId}</code></p>
        <a href={`/monthly-close?competence=${encodeURIComponent(result.carryover.destinationCompetence)}`}>{t('View destination month')}</a></>
      : <p>{result.status === 'pending' ? t('Confirmed as pending. This item still blocks closing.')
        : result.status === 'paid' ? t('Item marked paid.') : t('Item cancelled.')}</p>}</div>}
    <section className="monthly-close-readiness" aria-label={t('Close readiness')}>
      <h2>{t('Close readiness')}</h2>
      <p>{data.canClose ? t('No blockers found in this preview.') : t('Resolve every blocker before closing.')}</p>
      {data.blockers.length > 0 && <ul>{data.blockers.map((blocker) => {
        const account = 'accountId' in blocker ? data.accounts.find((entry) => entry.id === blocker.accountId) : undefined;
        const transaction = 'transactionId' in blocker
          ? Object.values(data.ordinary.statuses).flatMap((bucket) => bucket.items).find((entry) => entry.id === blocker.transactionId)
          : undefined;
        const label = blocker.kind === 'account_unclassified' ? 'Account class missing'
          : blocker.kind === 'account_unconfirmed' ? 'Opening not confirmed'
            : blocker.kind === 'account_opening_after_period' ? 'Opening is after this month'
              : blocker.kind === 'account_unsupported_class' ? 'Unsupported account class'
                : blocker.kind === 'legacy_paid_without_account' ? 'Paid legacy transaction has no account'
                  : blocker.kind === 'planned' ? 'Planned item unresolved' : 'Pending item unresolved';
        return <li key={`${blocker.kind}-${'accountId' in blocker ? blocker.accountId : blocker.transactionId}`}>
          {t(label)}: {account?.name ?? transaction?.description ?? ''}
        </li>;
      })}</ul>}
    </section>
    <section className="monthly-close-section" aria-label={t('Ordinary flows')}>
      <h2>{t('Ordinary flows')}</h2>
      <p>{t('Paid income')} <strong>{money(data.ordinary.totalIncomeCents)}</strong> · {t('Paid expenses')} <strong>{money(data.ordinary.totalExpenseCents)}</strong> · {t('Result')} <strong>{money(data.ordinary.resultCents)}</strong></p>
      <div className="monthly-close-grid">{(['paid', 'cancelled', 'planned', 'pending'] as const).map((status) => {
        const bucket = data.ordinary.statuses[status];
        return <article className="monthly-close-card" key={status}><h3>{t(statusLabels[status])} ({bucket.count})</h3>
          {bucket.count === 0 ? <p>{t('No items in this status.')}</p> : <ul>{bucket.items.map((item) => <li key={item.id}><span>{item.description}</span><strong>{money(item.amountCents)}</strong></li>)}</ul>}
        </article>;
      })}</div>
    </section>
    {onDecision && (data.ordinary.statuses.planned.count > 0 || data.ordinary.statuses.pending.count > 0) &&
      <section className="monthly-close-section" aria-label={t('Items requiring a decision')}>
        <h2>{t('Items requiring a decision')}</h2>
        <p>{t('Confirming keeps this item pending and still blocks closing.')}</p>
        <div className="monthly-close-decision-list">{(['planned', 'pending'] as const).flatMap((status) =>
          data.ordinary.statuses[status].items.map((item) => {
            const decide = (action: 'confirm' | 'cancel' | 'carry_over') => onDecision({
              householdId: data.householdId, competence: data.competence, transactionId: item.id, action,
            });
            return <article className="monthly-close-decision-card" key={item.id}>
              <div><strong>{item.description}</strong><span>{t(statusLabels[status])} · {money(item.amountCents)}</span></div>
              <div className="monthly-close-decision-actions">
                {status === 'planned' && <button type="button" className="button button-secondary" disabled={busyId !== null}
                  onClick={() => decide('confirm')}>{t('Confirm as pending')}</button>}
                {status === 'pending' && <PaymentDecision item={item} account={data.accounts.find((account) => account.id === item.accountId)}
                  busy={busyId !== null} onPay={(settledAt) => onDecision({ householdId: data.householdId,
                    competence: data.competence, transactionId: item.id, action: 'pay', settledAt })} />}
                <button type="button" className="button button-secondary" disabled={busyId !== null}
                  onClick={() => decide('cancel')}>{t('Cancel item')}</button>
                <button type="button" className="button button-secondary" disabled={busyId !== null}
                  onClick={() => decide('carry_over')}>{t('Carry to next month')}</button>
              </div>
            </article>;
          }))}</div>
      </section>}
    <section className="monthly-close-section" aria-label={t('Account balances')}>
      <h2>{t('Account balances')}</h2><p>{t('Verified balances use each end-of-day opening and signed postings through this month.')}</p>
      {data.accounts.length === 0 ? <p>{t('No accounts found.')}</p> : <div className="monthly-close-grid">{data.accounts.map((account) => <article className="monthly-close-card" key={account.id}>
        <h3>{account.name}</h3><p>{account.balanceClass === 'asset' ? t('Asset') : account.balanceClass === 'credit_card_liability' ? t('Credit card liability') : t('Unclassified')}</p>
        {account.opening !== null && <p>{t('Opening as of')} {account.opening.asOfDate}: {money(account.opening.balanceCents)}</p>}
        <strong>{account.balanceCents === null ? t('Unavailable') : money(account.balanceCents)}</strong>
        {account.blocker !== null && <p className="monthly-close-warning">{t(accountBlockerLabels[account.blocker])}</p>}
      </article>)}</div>}
    </section>
    <section className="monthly-close-section" aria-label={t('Patrimonial balances')}>
      <h2>{t('Patrimonial balances')}</h2><p>{t('These stocks carry forward separately from ordinary income and expenses.')}</p>
      <div className="monthly-close-grid">
        <article className="monthly-close-card"><h3>{t('Vault balance')}</h3><strong>{money(data.stocks.vaultBalanceCents)}</strong></article>
        <article className="monthly-close-card"><h3>{t('Investments balance')}</h3><strong>{data.stocks.investmentBalanceCents === null ? t('Unavailable') : money(data.stocks.investmentBalanceCents)}</strong></article>
        <article className="monthly-close-card"><h3>{t('Loans receivable')}</h3><strong>{money(data.stocks.loanOutstandingPrincipalCents)}</strong></article>
      </div>
    </section>
    <section className="monthly-close-section" aria-label={t('Food budget')}>
      <h2>{t('Food budget')}</h2><p>{t('Food does not roll over')}</p>
      <p>{t('Monthly limit')}: {data.food.limitCents === null ? t('Not configured') : money(data.food.limitCents)} · {t('Paid Food consumption')}: {money(data.food.paidConsumptionCents)}</p>
    </section>
  </main>;
}
