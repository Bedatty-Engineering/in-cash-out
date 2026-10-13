import { describe, expect, it } from 'vitest';

import { isTransactionWorkspacePath, primaryNavigationItems, transactionNavigationItems } from '../../src/lib/app-navigation.js';

describe('application navigation', () => {
  it('keeps transaction tools together and out of the primary navigation', () => {
    expect(primaryNavigationItems.map(({ href }) => href)).toEqual([
      '/dashboard', '/transactions', '/household',
    ]);
    expect(transactionNavigationItems.map(({ href }) => href)).toEqual([
      '/transactions', '/recurrences', '/installments',
    ]);
  });

  it('groups household accounts, reserve, income, and loans under one navigation entry', () => {
    expect(primaryNavigationItems.find(({ href }) => href === '/household')).toEqual({ href: '/household', label: 'Household' });
    expect(primaryNavigationItems.some(({ href }) => ['/accounts', '/vault', '/income', '/loans'].includes(href))).toBe(false);
  });

  it('shows the transaction workspace on every related route only', () => {
    expect(isTransactionWorkspacePath('/transactions')).toBe(true);
    expect(isTransactionWorkspacePath('/recurrences/series-1')).toBe(true);
    expect(isTransactionWorkspacePath('/installments')).toBe(true);
    expect(isTransactionWorkspacePath('/food')).toBe(false);
    expect(isTransactionWorkspacePath('/categories')).toBe(false);
    expect(isTransactionWorkspacePath('/dashboard')).toBe(false);
  });
});
