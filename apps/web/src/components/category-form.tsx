'use client';

import { useState, type FormEvent } from 'react';
import { useLanguage } from './language-provider';
import { LoadingIndicator } from './loading-indicator';

interface Choice {
  readonly id: string;
  readonly name: string;
}

interface CategoryFormProps {
  readonly categories: readonly Choice[];
  readonly householdId: string;
  readonly onSaved: () => void;
}

export function CategoryForm({ categories, householdId, onSaved }: CategoryFormProps) {
  const { t } = useLanguage();
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const formElement = event.currentTarget;
    const form = new FormData(formElement);
    const parentCategoryId = String(form.get('parentCategoryId') ?? '');
    setBusy(true);
    const response = await fetch('/api/v1/categories', {
      method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        householdId,
        name: String(form.get('name') ?? ''),
        type: String(form.get('type') ?? ''),
        ...(parentCategoryId === '' ? {} : { parentCategoryId }),
      }),
    }).catch(() => undefined);
    setBusy(false);
    if (response === undefined || !response.ok) {
      setError(t('The category could not be saved. Check administrator access and try again.'));
      return;
    }
    setError(null);
    formElement.reset();
    onSaved();
  }

  return (
    <form className="resource-form" onSubmit={submit}>
      <label>{t('Category name')}<input maxLength={160} name="name" required /></label>
      <label>{t('Category type')}<input maxLength={160} name="type" placeholder={t('For example, expense')} required /></label>
      <label>{t('Parent category')} <span className="optional-label">{t('(optional)')}</span><select defaultValue="" name="parentCategoryId"><option value="">{t('No parent')}</option>{categories.map((category) => <option key={category.id} value={category.id}>{category.name}</option>)}</select></label>
      {error === null ? null : <p className="form-error" role="alert">{error}</p>}
      <button aria-busy={busy} className="button button-primary" disabled={busy} type="submit">{busy ? <LoadingIndicator label={t('Saving…')} size="inline" /> : t('Save category')}</button>
    </form>
  );
}
