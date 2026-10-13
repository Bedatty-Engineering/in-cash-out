'use client';

import { useState, type FormEvent } from 'react';
import { createIdempotencyKey } from '../lib/idempotency-key';
import { localizedMutationError } from '../lib/api-error';
import { useLanguage } from './language-provider';
import { LoadingIndicator } from './loading-indicator';
import { MoneyInput } from './money-input';

interface Choice {
  readonly id: string;
  readonly name: string;
}

interface TransactionFormProps {
  readonly accounts: readonly Choice[];
  readonly categories: readonly Choice[];
  readonly competence: string;
  readonly householdId: string;
  readonly onSaved: () => void;
}

export function parsePositiveCents(value: string): number | undefined {
  const match = value.trim().match(/^(\d+)(?:\.(\d{1,2}))?$/);
  if (match === null) return undefined;
  const whole = Number(match[1]);
  const cents = Number((match[2] ?? '').padEnd(2, '0'));
  const total = whole * 100 + cents;
  return Number.isSafeInteger(total) && total > 0 ? total : undefined;
}

export function TransactionForm({ accounts, categories, competence, householdId, onSaved }: TransactionFormProps) {
  const { t } = useLanguage();
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    const formElement = event.currentTarget;
    const form = new FormData(formElement);
    const amountCents = parsePositiveCents(String(form.get('amount') ?? ''));
    if (amountCents === undefined) {
      setError(t('Enter an amount greater than zero with no more than two decimal places.'));
      return;
    }
    const dueDate = String(form.get('dueDate') ?? '');
    const accountId = String(form.get('accountId') ?? '');
    const categoryId = String(form.get('categoryId') ?? '');
    const type = String(form.get('type') ?? 'expense');
    const selectedPaymentMethod = String(form.get('paymentMethod') ?? '');
    setBusy(true);
    try {
      const response = await fetch('/api/v1/transactions', {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'idempotency-key': createIdempotencyKey() },
        body: JSON.stringify({
          householdId,
          description: String(form.get('description') ?? ''),
          type,
          amountCents,
          competence: String(form.get('competence') ?? competence),
          ...(dueDate === '' ? {} : { dueDate }),
          status: String(form.get('status') ?? 'pending'),
          responsibleParty: String(form.get('responsibleParty') ?? 'shared'),
          ...(accountId === '' ? {} : { accountId }),
          ...(type === 'transfer' || categoryId === '' ? {} : { categoryId }),
          paymentMethod: type === 'transfer' ? 'pix' : (selectedPaymentMethod || null),
          note: String(form.get('note') ?? '') || null,
        }),
      });
      if (!response.ok) {
        setError(response.status === 400
          ? t('Check the transaction details and try again.')
          : await localizedMutationError(response, t, 'The transaction could not be saved.'));
        return;
      }
      formElement.reset();
      onSaved();
    } catch {
      setError(t('The transaction could not be saved. Check your connection and try again.'));
    } finally {
      setBusy(false);
    }
  }

  return (
    <form className="transaction-form" onSubmit={submit}>
      <label>{t('Description')}<input autoComplete="off" maxLength={500} name="description" required /></label>
      <div className="form-pair">
        <label>{t('Type')}<select defaultValue="expense" name="type"><option value="expense">{t('Expense')}</option><option value="income">{t('Income')}</option><option value="transfer">{t('Pix outflow (excluded from ordinary totals)')}</option></select></label>
        <label>{t('Amount (BRL)')}<MoneyInput name="amount" required /></label>
      </div>
      <div className="form-pair">
        <label>{t('Accounting period')}<input defaultValue={competence} name="competence" required type="month" /></label>
        <label>{t('Due date')}<input name="dueDate" type="date" /></label>
      </div>
      <div className="form-pair">
        <label>{t('Responsible party')}<select defaultValue="shared" name="responsibleParty"><option value="shared">{t('Shared')}</option><option value="he">{t('He')}</option><option value="she">{t('She')}</option></select></label>
        <label>{t('Status')}<select defaultValue="pending" name="status"><option value="pending">{t('Pending')}</option><option value="planned">{t('Planned')}</option></select></label>
      </div>
      <div className="form-pair">
        <label>{t('Account')}<select defaultValue="" name="accountId"><option value="">{t('No account selected')}</option>{accounts.map((account) => <option key={account.id} value={account.id}>{account.name}</option>)}</select></label>
        <label>{t('Category')}<select defaultValue="" name="categoryId"><option value="">{t('No category selected')}</option>{categories.map((category) => <option key={category.id} value={category.id}>{category.name}</option>)}</select></label>
      </div>
      <label>{t('Payment method')}<select defaultValue="" name="paymentMethod"><option value="">{t('Not specified')}</option><option value="pix">Pix</option><option value="food_benefit_card">{t('Food benefit card')}</option><option value="credit_card">{t('Credit card')}</option><option value="other">{t('Other')}</option></select></label>
      <label>{t('Note')} <span className="optional-label">{t('(optional)')}</span><textarea maxLength={4000} name="note" rows={2} /></label>
      {error === null ? null : <p className="form-error" role="alert">{error}</p>}
      <button aria-busy={busy} className="button button-primary" disabled={busy} type="submit">{busy ? <LoadingIndicator label={t('Saving…')} size="inline" /> : t('Save transaction')}</button>
    </form>
  );
}
