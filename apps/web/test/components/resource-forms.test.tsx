import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';

import { AccountForm } from '../../src/components/account-form.js';
import { AccountOpeningForm } from '../../src/components/account-opening-form.js';
import { CategoryForm } from '../../src/components/category-form.js';
import { InlineCategoryManager } from '../../src/components/inline-category-manager.js';
import { translate } from '../../src/lib/language.js';
import { accountBalanceClassForType } from '../../src/lib/account-type.js';

describe('resource forms', () => {
  it('renders a curated account type choice and opening confirmation fields', () => {
    const markup = renderToStaticMarkup(<AccountForm householdId="10000000-0000-4000-8000-000000000001" onSaved={() => undefined} />);
    expect(markup).toContain('Account name');
    expect(markup).toContain('Checking account');
    expect(markup).toContain('Credit card');
    expect(markup).not.toContain('Balance class');
    expect(markup).toContain('Opening balance (BRL)');
    expect(markup).toContain('As-of date');
    expect(markup).toMatch(/name="asOfDate"[^>]*value="\d{4}-\d{2}-\d{2}"/);
  });

  it('derives the existing internal balance class from the selected account type', () => {
    expect(accountBalanceClassForType('checking_account')).toBe('asset');
    expect(accountBalanceClassForType('food_benefit_card')).toBe('asset');
    expect(accountBalanceClassForType('credit_card')).toBe('credit_card_liability');
    expect(accountBalanceClassForType('unrecognized_legacy_type')).toBeUndefined();
  });

  it('renders an account type choice for unclassified legacy accounts', () => {
    const markup = renderToStaticMarkup(<AccountOpeningForm accountId="10000000-0000-4000-8000-000000000002" balanceClass={null} householdId="10000000-0000-4000-8000-000000000001" onSaved={() => undefined} type="" />);
    expect(markup).toContain('Account type');
    expect(markup).toContain('Checking account');
    expect(markup).not.toContain('Balance class');
    expect(markup).toContain('Confirm opening snapshot');
    expect(markup).toContain('As-of date');
    expect(translate('Confirm opening snapshot', 'pt-BR')).toBe('Confirmar saldo inicial');
  });

  it('renders category type and optional parent fields', () => {
    const markup = renderToStaticMarkup(<CategoryForm categories={[]} householdId="10000000-0000-4000-8000-000000000001" onSaved={() => undefined} />);
    expect(markup).toContain('Category type');
    expect(markup).toContain('No parent');
  });

  it('keeps category setup available inside the transaction workspace', () => {
    const markup = renderToStaticMarkup(<InlineCategoryManager categories={[{ id: 'food', name: 'Food', parentCategoryId: null, type: 'expense' }]} householdId="10000000-0000-4000-8000-000000000001" onChanged={() => undefined} />);
    expect(markup).toContain('Manage categories');
    expect(markup).toContain('Category name');
    expect(markup).toContain('Food');
    expect(markup).toContain('aria-label="Remove Food"');
  });
});
