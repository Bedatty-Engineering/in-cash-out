'use client';

import { useCallback, useEffect, useState, type FormEvent } from 'react';

import { createIdempotencyKey } from '../lib/idempotency-key';
import { localizedMutationError } from '../lib/api-error';
import { formatCurrency } from '../lib/language';
import { centsFromAmount } from './account-form';
import { AppDialog } from './app-dialog';
import { useLanguage } from './language-provider';
import { LoadingIndicator } from './loading-indicator';
import { MoneyInput } from './money-input';

interface Account {
  readonly id: string;
  readonly name: string;
  readonly balanceClass: 'asset' | 'credit_card_liability' | null;
  readonly opening: { readonly asOfDate: string } | null;
}

interface ManualMovement {
  readonly id: string;
  readonly kind: 'increase' | 'decrease';
  readonly amountCents: number;
  readonly effectiveDate: string;
  readonly description: string;
  readonly status: 'completed' | 'reversed';
  readonly reversalReason: string | null;
}

interface AccountManualMovementDialogProps {
  readonly account: Account;
  readonly householdId: string;
  readonly onClose: () => void;
  readonly onSaved: () => void;
}

function todayInBrazil(): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo' }).format(new Date());
}

function nextDate(value: string): string {
  const date = new Date(`${value}T00:00:00.000Z`);
  date.setUTCDate(date.getUTCDate() + 1);
  return date.toISOString().slice(0, 10);
}

export function AccountManualMovementDialog({ account, householdId, onClose, onSaved }: AccountManualMovementDialogProps) {
  const { t, language } = useLanguage();
  const [movements, setMovements] = useState<readonly ManualMovement[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [reversingId, setReversingId] = useState<string | null>(null);

  const loadMovements = useCallback(async () => {
    const response = await fetch(`/api/v1/accounts/${account.id}/manual-movements?householdId=${encodeURIComponent(householdId)}&limit=50`, { cache: 'no-store' }).catch(() => undefined);
    if (response === undefined || !response.ok) {
      setError(t('Account movement history could not be loaded.'));
    } else {
      setMovements(await response.json() as readonly ManualMovement[]);
    }
    setLoading(false);
  }, [account.id, householdId, t]);

  useEffect(() => { void loadMovements(); }, [loadMovements]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const formElement = event.currentTarget;
    const form = new FormData(formElement);
    const amountCents = centsFromAmount(String(form.get('amountCents') ?? ''));
    if (amountCents === undefined || amountCents <= 0) {
      setError(t('Enter a positive amount with no more than two decimal places.'));
      return;
    }
    setBusy(true);
    setError(null);
    const response = await fetch(`/api/v1/accounts/${account.id}/manual-movements`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'idempotency-key': createIdempotencyKey() },
      body: JSON.stringify({ householdId, kind: String(form.get('kind')), amountCents,
        effectiveDate: String(form.get('effectiveDate')), description: String(form.get('description')) }),
    }).catch(() => undefined);
    setBusy(false);
    if (response === undefined || !response.ok) {
      setError(response === undefined ? t('The account movement could not be saved.') : await localizedMutationError(response, t, 'The account movement could not be saved.'));
      return;
    }
    formElement.reset();
    onSaved();
    setLoading(true);
    await loadMovements();
  }

  async function reverse(event: FormEvent<HTMLFormElement>, movementId: string) {
    event.preventDefault();
    const reason = String(new FormData(event.currentTarget).get('reason') ?? '').trim();
    if (reason.length === 0) return;
    setBusy(true);
    setError(null);
    const response = await fetch(`/api/v1/accounts/${account.id}/manual-movements/${movementId}/reverse`, {
      method: 'POST', headers: { 'content-type': 'application/json', 'idempotency-key': createIdempotencyKey() },
      body: JSON.stringify({ householdId, reason }),
    }).catch(() => undefined);
    setBusy(false);
    if (response === undefined || !response.ok) {
      setError(response === undefined ? t('The account movement could not be reversed.') : await localizedMutationError(response, t, 'The account movement could not be reversed.'));
      return;
    }
    setReversingId(null);
    setLoading(true);
    onSaved();
    await loadMovements();
  }

  const isCard = account.balanceClass === 'credit_card_liability';
  return <AppDialog onClose={onClose} title={t('Account movements')}>
    <p className="app-modal-copy">{account.name} · {t('Manual changes are dated and audited. Linked transactions, loans, and investments post automatically; do not add them again here.')}</p>
    <form className="resource-form" onSubmit={(event) => void submit(event)}>
      <label>{t('Movement')}<select name="kind"><option value="increase">{t(isCard ? 'Increase amount owed' : 'Add to balance')}</option><option value="decrease">{t(isCard ? 'Reduce amount owed' : 'Subtract from balance')}</option></select></label>
      <label>{t('Amount (BRL)')}<MoneyInput name="amountCents" required /></label>
      <label>{t('Effective date')}<input defaultValue={todayInBrazil()} max={todayInBrazil()} min={account.opening === null ? undefined : nextDate(account.opening.asOfDate)} name="effectiveDate" required type="date" /></label>
      <label>{t('Description')}<input maxLength={160} name="description" required /></label>
      {error === null ? null : <p className="form-error" role="alert">{error}</p>}
      <button className="button button-primary" disabled={busy || loading} type="submit">{busy ? <LoadingIndicator label={t('Saving…')} size="inline" /> : t('Save manual movement')}</button>
    </form>
    <section className="account-manual-history" aria-labelledby="account-manual-history-title">
      <h3 id="account-manual-history-title">{t('Recent manual movements')}</h3>
      {loading ? <LoadingIndicator label={t('Loading movement history…')} size="section" /> : movements.length === 0 ? <p className="empty-copy">{t('No manual movements yet.')}</p> : <ul className="account-manual-history-list">{movements.map((movement) => <li key={movement.id}>
        <div><strong>{movement.description}</strong><small>{movement.effectiveDate} · {t(movement.kind === 'increase' ? 'Increase' : 'Decrease')}{movement.status === 'reversed' ? ` · ${t('Reversed')}` : ''}</small>
          {movement.status === 'reversed' && movement.reversalReason ? <small>{t('Reason')}: {movement.reversalReason}</small> : null}
          {reversingId === movement.id ? <form className="account-manual-reversal-form" onSubmit={(event) => void reverse(event, movement.id)}><label>{t('Reversal reason')}<input name="reason" required maxLength={240} /></label><button className="button button-danger" disabled={busy} type="submit">{t('Reverse movement')}</button><button className="button button-secondary" onClick={() => setReversingId(null)} type="button">{t('Cancel')}</button></form> : null}
        </div>
        <strong className={movement.kind === 'increase' ? 'account-manual-positive' : 'account-manual-negative'}>{movement.kind === 'increase' ? '+' : '−'}{formatCurrency(movement.amountCents, language)}</strong>
        {movement.status === 'completed' && reversingId !== movement.id ? <button className="button button-danger" disabled={busy} onClick={() => setReversingId(movement.id)} type="button">{t('Reverse')}</button> : null}
      </li>)}</ul>}
    </section>
  </AppDialog>;
}
