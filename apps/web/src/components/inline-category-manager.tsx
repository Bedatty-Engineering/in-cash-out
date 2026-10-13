'use client';

import { useState } from 'react';

import { CategoryForm } from './category-form';
import { useLanguage } from './language-provider';
import { useAppConfirmation } from './confirmation-dialog';

interface Category {
  readonly id: string;
  readonly name: string;
}

interface InlineCategoryManagerProps {
  readonly categories: readonly Category[];
  readonly householdId: string;
  readonly onChanged: () => void;
}

export function InlineCategoryManager({ categories, householdId, onChanged }: InlineCategoryManagerProps) {
  const { t } = useLanguage();
  const { requestConfirmation, confirmationDialog } = useAppConfirmation();
  const [error, setError] = useState<string | null>(null);

  async function remove(category: Category) {
    if (!await requestConfirmation({ title: t('Remove category?'), message: `${t('Remove')} “${category.name}” ${t('from the active list?')}`, confirmLabel: t('Remove'), cancelLabel: t('Cancel'), tone: 'danger' })) return;
    const response = await fetch(`/api/v1/categories/${category.id}?householdId=${encodeURIComponent(householdId)}`, { method: 'DELETE' }).catch(() => undefined);
    if (response === undefined || !response.ok) {
      setError(t('The category could not be removed. Check administrator access and try again.'));
      return;
    }
    setError(null);
    onChanged();
  }

  return (
    <>
    <details className="category-manager">
      <summary>{t('Manage categories')}</summary>
      <div className="category-manager-panel">
        <section aria-labelledby="inline-category-title">
          <div className="section-heading"><h2 id="inline-category-title">{t('Manage categories')}</h2><p>{t('Use the labels that make sense for your household.')}</p></div>
          <CategoryForm categories={categories} householdId={householdId} onSaved={onChanged} />
        </section>
        {error === null ? null : <p className="form-error" role="alert">{error}</p>}
        {categories.length === 0 ? <p className="empty-copy">{t('No categories yet. Add one when you are ready.')}</p> : (
          <ul className="category-manager-list">{categories.map((category) => (
            <li key={category.id}>
              <strong>{category.name}</strong>
              <button aria-label={`${t('Remove')} ${category.name}`} className="text-button text-button-muted" onClick={() => void remove(category)} type="button">{t('Remove')}</button>
            </li>
          ))}</ul>
        )}
      </div>
    </details>
    {confirmationDialog}
    </>
  );
}
