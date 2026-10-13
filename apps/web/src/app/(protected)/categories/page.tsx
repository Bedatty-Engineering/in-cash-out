'use client';

import { useCallback, useEffect, useState } from 'react';

import { CategoryForm } from '../../../components/category-form';
import { RefreshButton, useCurrentHouseholdId, useRegisterRefreshHandler } from '../../../components/app-shell';
import { useLanguage } from '../../../components/language-provider';
import { LoadingIndicator } from '../../../components/loading-indicator';
import { useAppConfirmation } from '../../../components/confirmation-dialog';

interface Category {
  readonly id: string;
  readonly name: string;
  readonly parentCategoryId: string | null;
  readonly type: string;
}

export default function CategoriesPage() {
  const { t } = useLanguage();
  const { requestConfirmation, confirmationDialog } = useAppConfirmation();
  const householdId = useCurrentHouseholdId();
  const [categories, setCategories] = useState<readonly Category[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [loaded, setLoaded] = useState(false);

  const load = useCallback(async () => {
    if (householdId === undefined) return;
    setLoaded(false);
    const response = await fetch(`/api/v1/categories?householdId=${encodeURIComponent(householdId)}&limit=100`, { cache: 'no-store' }).catch(() => undefined);
    if (response === undefined || !response.ok) {
      setError(t('Categories could not be loaded. Try again.'));
      setLoaded(true);
      return;
    }
    setError(null);
    setCategories(await response.json() as readonly Category[]);
    setLoaded(true);
  }, [householdId]);

  useRegisterRefreshHandler(load);
  useEffect(() => { void load(); }, [load]);

  async function removeCategory(category: Category) {
    if (householdId === undefined || !await requestConfirmation({ title: t('Remove category?'), message: `${t('Remove')} “${category.name}” ${t('from the active list?')}`, confirmLabel: t('Remove'), cancelLabel: t('Cancel'), tone: 'danger' })) return;
    const response = await fetch(`/api/v1/categories/${category.id}?householdId=${encodeURIComponent(householdId)}`, { method: 'DELETE' }).catch(() => undefined);
    if (response === undefined || !response.ok) setError(t('The category could not be removed. Check administrator access and try again.'));
    else await load();
  }

  if (householdId === undefined) return <main className="content"><LoadingIndicator label={t('Loading categories…')} size="section" /></main>;

  return (
    <>
    <main className="content">
      <div className="page-heading"><div><p className="panel-kicker">{t('Your household setup')}</p><h1>{t('Categories')}</h1><p className="muted-copy">{t('Use the labels that make sense for your household.')}</p></div></div>
      <div className="resource-layout">
        <section className="entry-panel" aria-labelledby="new-category-title"><div className="section-heading"><h2 id="new-category-title">{t('Add a category')}</h2><p>{t('Category types remain open labels.')}</p></div><CategoryForm categories={categories} householdId={householdId} onSaved={() => void load()} /></section>
        <section className="resource-list" aria-labelledby="category-list-title">
          <header className="account-list-heading"><h2 id="category-list-title">{t('Household categories')}</h2><div className="account-list-actions"><RefreshButton disabled={!loaded} /></div></header>
          {error === null ? null : <p className="form-error" role="alert">{error}</p>}
          {!loaded ? <LoadingIndicator label={t('Loading categories…')} size="section" /> : categories.length === 0
            ? <p className="empty-copy">{t('No categories yet. Add one when you are ready.')}</p>
            : <ul>{categories.map((category) => (
              <li className="resource-row" key={category.id}>
                <div><h3>{category.name}</h3><p>{category.type}{category.parentCategoryId === null ? '' : ` · ${t('Subcategory')}`}</p></div>
                <button className="text-button text-button-muted" onClick={() => void removeCategory(category)} type="button">{t('Remove')}</button>
              </li>
            ))}</ul>}
        </section>
      </div>
    </main>
    {confirmationDialog}
    </>
  );
}
