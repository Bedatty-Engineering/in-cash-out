'use client';

import { useState, type FormEvent } from 'react';
import { accountBalanceClassForType } from '../lib/account-type';
import { useLanguage } from './language-provider';
import { LoadingIndicator } from './loading-indicator';
import { MoneyInput } from './money-input';
import { AccountTypeSelect } from './account-type-select';

interface AccountFormProps {
  readonly householdId: string;
  readonly onSaved: (openingConfirmed: boolean) => void;
}

function todayInBrazil(): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo' }).format(new Date());
}

export function centsFromAmount(value: string): number | undefined {
  const match = value.trim().match(/^(-?)(\d+)(?:\.(\d{1,2}))?$/);
  if (match === null) return undefined;
  const amount = Number(match[2]) * 100 + Number((match[3] ?? '').padEnd(2, '0'));
  const cents = match[1] === '-' ? -amount : amount;
  return Number.isSafeInteger(cents) ? cents : undefined;
}

export function AccountForm({ householdId, onSaved }: AccountFormProps) {
  const { t } = useLanguage();
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [accountCreated, setAccountCreated] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const type = String(form.get('type') ?? '');
    const balanceClass = accountBalanceClassForType(type);
    if (balanceClass === undefined) {
      setError(t('Select a valid account type.'));
      return;
    }
    const openingBalanceCents = centsFromAmount(String(form.get('openingBalance') ?? ''));
    if (openingBalanceCents === undefined) {
      setError(t('Enter a valid opening balance with no more than two decimal places.'));
      return;
    }
    const formElement = event.currentTarget;
    setBusy(true);
    const response = await fetch('/api/v1/accounts', {
      method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ householdId, name: String(form.get('name') ?? ''), type, balanceClass }),
    }).catch(() => undefined);
    if (response === undefined || !response.ok) {
      setBusy(false);
      setError(t('The account could not be saved. Check administrator access and try again.'));
      return;
    }
    const account = await response.json() as { readonly id: string };
    setAccountCreated(true);
    const opening = await fetch(`/api/v1/accounts/${account.id}/opening?householdId=${encodeURIComponent(householdId)}`, {
      method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ asOfDate: String(form.get('asOfDate') ?? ''), balanceCents: openingBalanceCents }),
    }).catch(() => undefined);
    setBusy(false);
    if (opening === undefined || !opening.ok) {
      setError(t('The account was created, but its opening could not be confirmed. Complete it in the account list.'));
      onSaved(false);
      return;
    }
    setError(null);
    formElement.reset();
    onSaved(true);
  }

  return (
    <form className="resource-form" onSubmit={submit}>
      <label>{t('Account name')}<input maxLength={160} name="name" required /></label>
      <label>{t('Account type')}<AccountTypeSelect /></label>
      <label>{t('Opening balance (BRL)')}<MoneyInput allowNegative name="openingBalance" required /></label>
      <label>{t('As-of date')}<input defaultValue={todayInBrazil()} max={todayInBrazil()} name="asOfDate" required type="date" /></label>
      {error === null ? null : <p className="form-error" role="alert">{error}</p>}
      <button aria-busy={busy} className="button button-primary" disabled={busy || accountCreated} type="submit">{busy ? <LoadingIndicator label={t('Saving…')} size="inline" /> : accountCreated ? t('Account created') : t('Save account')}</button>
    </form>
  );
}
