'use client';

import { useState, type FormEvent } from 'react';

import { accountBalanceClassForType } from '../lib/account-type';
import { localizedMutationError } from '../lib/api-error';
import { useLanguage } from './language-provider';
import { LoadingIndicator } from './loading-indicator';
import { AccountTypeSelect } from './account-type-select';

interface EditableAccount {
  readonly id: string;
  readonly name: string;
  readonly type: string;
  readonly balanceClass: 'asset' | 'credit_card_liability' | null;
  readonly openingConfirmed: boolean;
}

interface AccountEditFormProps {
  readonly account: EditableAccount;
  readonly householdId: string;
  readonly onSaved: () => void;
}

export function AccountEditForm({ account, householdId, onSaved }: AccountEditFormProps) {
  const { t } = useLanguage();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const name = String(form.get('name') ?? '').trim();
    const type = String(form.get('type') ?? '');
    const selectedBalanceClass = accountBalanceClassForType(type);
    if (selectedBalanceClass === undefined && type !== account.type) {
      setError(t('Select a valid account type.'));
      return;
    }
    if (account.balanceClass !== null && selectedBalanceClass !== undefined && selectedBalanceClass !== account.balanceClass) {
      setError(t('Account type cannot change the balance behavior after an opening balance is confirmed.'));
      return;
    }

    setBusy(true);
    const response = await fetch(`/api/v1/accounts/${account.id}?householdId=${encodeURIComponent(householdId)}`, {
      method: 'PATCH',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        name,
        type,
        ...(selectedBalanceClass === undefined || account.openingConfirmed ? {} : { balanceClass: selectedBalanceClass }),
      }),
    }).catch(() => undefined);
    setBusy(false);
    if (response === undefined || !response.ok) {
      setError(response === undefined
        ? t('The account could not be updated. Check your connection and try again.')
        : await localizedMutationError(response, t, 'The account could not be updated. Check your connection and try again.'));
      return;
    }
    setError(null);
    onSaved();
  }

  return (
    <form className="resource-form" onSubmit={submit}>
      <label>{t('Account name')}<input defaultValue={account.name} maxLength={160} name="name" required /></label>
      <label>{t('Account type')}<AccountTypeSelect
        {...(account.balanceClass === null ? {} : { compatibleWithBalanceClass: account.balanceClass })}
        defaultValue={account.type}
      /></label>
      {account.balanceClass !== null ? <p className="muted-copy">{t('Choose a compatible account type so existing balances and movements remain consistent.')}</p> : null}
      {error === null ? null : <p className="form-error" role="alert">{error}</p>}
      <button aria-busy={busy} className="button button-primary" disabled={busy} type="submit">{busy ? <LoadingIndicator label={t('Saving…')} size="inline" /> : t('Save changes')}</button>
    </form>
  );
}
