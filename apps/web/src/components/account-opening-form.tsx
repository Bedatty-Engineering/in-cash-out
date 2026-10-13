'use client';

import { useState, type FormEvent } from 'react';

import { centsFromAmount } from './account-form';
import { accountBalanceClassForType } from '../lib/account-type';
import { localizedMutationError } from '../lib/api-error';
import { AccountTypeSelect } from './account-type-select';
import { useLanguage } from './language-provider';
import { LoadingIndicator } from './loading-indicator';
import { MoneyInput } from './money-input';

function todayInBrazil(): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo' }).format(new Date());
}

interface AccountOpeningFormProps {
  readonly accountId: string;
  readonly balanceClass: 'asset' | 'credit_card_liability' | null;
  readonly householdId: string;
  readonly onSaved: () => void;
  readonly type: string;
}

export function AccountOpeningForm({ accountId, balanceClass, householdId, onSaved, type }: AccountOpeningFormProps) {
  const { t } = useLanguage();
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const balanceCents = centsFromAmount(String(form.get('openingBalance') ?? ''));
    if (balanceCents === undefined) {
      setError(t('Enter a valid opening balance with no more than two decimal places.'));
      return;
    }
    setBusy(true);
    const path = `/api/v1/accounts/${accountId}?householdId=${encodeURIComponent(householdId)}`;
    if (balanceClass === null) {
      const accountType = String(form.get('type') ?? '');
      const selectedBalanceClass = accountBalanceClassForType(accountType);
      if (selectedBalanceClass === undefined) {
        setBusy(false);
        setError(t('Select a valid account type.'));
        return;
      }
      const classification = await fetch(path, {
        method: 'PATCH', headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ type: accountType, balanceClass: selectedBalanceClass }),
      }).catch(() => undefined);
      if (classification === undefined || !classification.ok) {
        setBusy(false);
        setError(t('The account classification could not be saved.'));
        return;
      }
    }
    const response = await fetch(`/api/v1/accounts/${accountId}/opening?householdId=${encodeURIComponent(householdId)}`, {
      method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ balanceCents, asOfDate: String(form.get('asOfDate') ?? '') }),
    }).catch(() => undefined);
    setBusy(false);
    if (response === undefined || !response.ok) {
      setError(response === undefined
        ? t('The opening snapshot could not be confirmed.')
        : await localizedMutationError(response, t, 'The opening snapshot could not be confirmed.'));
      return;
    }
    setError(null);
    onSaved();
  }

  return (
    <form className="resource-form" onSubmit={submit}>
      {balanceClass === null ? <label>{t('Account type')}<AccountTypeSelect defaultValue={type} /></label> : null}
      <label>{t('Opening balance (BRL)')}<MoneyInput allowNegative name="openingBalance" required /></label>
      <label>{t('As-of date')}<input defaultValue={todayInBrazil()} max={todayInBrazil()} name="asOfDate" required type="date" /></label>
      {error === null ? null : <p className="form-error" role="alert">{error}</p>}
      <button aria-busy={busy} className="button button-primary" disabled={busy} type="submit">{busy ? <LoadingIndicator label={t('Saving…')} size="inline" /> : t('Confirm opening snapshot')}</button>
    </form>
  );
}
