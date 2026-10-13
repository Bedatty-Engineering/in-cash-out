import { describe, expect, it } from 'vitest';

import { formatCurrency, isNavigationItemActive, LANGUAGE_STORAGE_KEY, readSavedLanguage, saveLanguage, translate } from '../../src/lib/language.js';

describe('language preferences', () => {
  it('defaults to English and translates the navigation into Brazilian Portuguese', () => {
    expect(readSavedLanguage({ getItem: () => null })).toBe('en');
    expect(translate('Dashboard', 'en')).toBe('Dashboard');
    expect(translate('Dashboard', 'pt-BR')).toBe('Painel');
  });

  it('restores only a supported saved language', () => {
    expect(readSavedLanguage({ getItem: () => 'pt-BR' })).toBe('pt-BR');
    expect(readSavedLanguage({ getItem: () => 'fr' })).toBe('en');
    expect(readSavedLanguage({ getItem: () => { throw new Error('Storage disabled'); } })).toBe('en');
  });

  it('persists the selected language under the app preference key', () => {
    let savedKey = '';
    let savedValue = '';
    saveLanguage({ setItem: (key, value) => { savedKey = key; savedValue = value; } }, 'pt-BR');
    expect(savedKey).toBe(LANGUAGE_STORAGE_KEY);
    expect(savedValue).toBe('pt-BR');
  });

  it('matches both exact and nested navigation routes without matching sibling paths', () => {
    expect(isNavigationItemActive('/transactions', '/transactions')).toBe(true);
    expect(isNavigationItemActive('/transactions/new', '/transactions')).toBe(true);
    expect(isNavigationItemActive('/transactions-old', '/transactions')).toBe(false);
  });

  it('formats BRL using the selected display language', () => {
    expect(formatCurrency(123456, 'pt-BR')).toBe(new Intl.NumberFormat('pt-BR', { currency: 'BRL', style: 'currency' }).format(1234.56));
    expect(formatCurrency(123456, 'en')).toBe(new Intl.NumberFormat('en-US', { currency: 'BRL', style: 'currency' }).format(1234.56));
  });

  it('translates the visible transaction, account, and income controls', () => {
    const visibleCopy = [
      'Household activity', 'Payment method filter', 'Participant', 'Company',
      'Household', 'Household finances', 'Manage accounts, income, reserve, loans, and investments in one place.', 'Household sections',
      'New recurring transaction', 'Occurrences are generated through December of next year.',
      'Delete recurrence', 'Delete recurrence?', 'This stops the rule from generating new transactions. Existing transactions and their history will be kept.',
      'Confirm deletion', 'Deleting…', 'Unable to delete this recurrence.',
      'Select a party', 'Repeat every', 'End date', '(optional, inclusive)',
      'Create recurrence', 'Recurrence rules', 'No recurring transactions configured yet.',
      'Only this occurrence', 'This occurrence and future eligible occurrences',
      'Occurrence history', 'Purchase schedule', 'New purchase', 'Purchase description',
      'Total amount', 'Number of installments', 'First due date', 'Initial status',
      'Each installment starts with the accounting month of its due date. Account and category can be added to installments later.',
      'Household reserve', 'Vault balance', 'Add a movement', 'Movement history',
      'Counterparty receivables', 'Outstanding receivables', 'Add an advance',
      'Counterparty name', 'Record repayment', 'Budget alerts', 'Save limit',
      'Email address', 'Password', 'Sign in',
      'Account impact', 'Due', 'Advanced', 'Choose an account', 'Cancel receivable',
      'No repayments recorded.', 'Load more receivables', 'Household activity',
      'Cancel future installments', 'Create a purchase schedule to see each amount, due date, and payment status.',
      'Paid and individually edited occurrences remain unchanged. A selected occurrence becomes the anchor for the updated schedule.',
      'Unable to load recurrence rules.', 'Vault movement saved.', 'The Vault movement could not be saved. Check your connection and try again.',
      'Installment plans could not be loaded. Try again.', 'Income sources could not be loaded. Try again.',
      'as paid now?', 'Change plan total', 'Recalculate eligible future rows', 'purchased',
      'installments', 'active balance', 'Installment', 'competence', 'protected from series changes',
      'Add installment plan', 'Refresh', 'Complete', 'Cancel', 'Mark completed',
      'Vault movement saved.', 'The Vault movement could not be saved. Check your connection and try again.',
      'Transaction', 'Deleted', 'None',
      'Forgot your password?', 'Account access', 'Recover your password',
      'Enter your account email. If it belongs to an account, a recovery link will be sent.',
      'Send recovery link', 'Sending recovery request…',
      'Password recovery is unavailable. Try again later.',
      'If this email belongs to an account, a recovery link is available in the local Mailpit inbox.',
      'Open local Mailpit', 'Back to sign in', 'Choose a new password',
      'Use the recovery link to set a new password for your account.', 'New password',
      'Confirm new password', 'Passwords do not match.',
      'This recovery link is invalid or expired. Request a new one.',
      'Password could not be updated. Try again later.',
      'The password was rejected by the authentication service. Choose another password.',
      'Updating password…', 'Save new password',
      'Your password has been updated. You can now sign in with it.', 'Request another link',
    ];
    for (const copy of visibleCopy) expect(translate(copy, 'pt-BR'), copy).not.toBe(copy);
  });
});
