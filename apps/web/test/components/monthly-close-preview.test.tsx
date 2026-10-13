import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';

import type { MonthlyCloseDecisionInput, MonthlyClosePreviewResponse } from '@in-cash-out/contracts/monthly-close';
import { MonthlyClosePreview, MonthlyCloseLoadError, submitMonthlyCloseDecision, monthlyClosePaymentIssue,
  settlementDateToTimestamp, settlementDateIssue } from '../../src/components/monthly-close-preview.js';
import { LanguageProvider } from '../../src/components/language-provider.js';
import { translate } from '../../src/lib/language.js';

const accountId = '10000000-0000-4000-8000-000000000001';
const transactionId = '10000000-0000-4000-8000-000000000002';
const item = { id: transactionId, type: 'expense' as const, description: 'Synthetic expense', amountCents: 100, accountId: null, paymentMethod: null, dueDate: '2026-08-20' };
const verifiedAccount = { id: accountId, name: 'Synthetic account', active: true, deleted: false, balanceClass: 'asset',
  opening: { id: accountId, asOfDate: '2026-08-01', balanceCents: 0 }, balanceCents: 0, blocker: null };
const preview: MonthlyClosePreviewResponse = {
  householdId: '10000000-0000-4000-8000-000000000003', competence: '2026-08', canClose: false,
  blockers: [{ kind: 'account_unconfirmed', accountId }, { kind: 'planned', transactionId }],
  ordinary: { totalIncomeCents: 200, totalExpenseCents: 100, resultCents: 100,
    statuses: { paid: { count: 1, items: [item] }, cancelled: { count: 0, items: [] },
      planned: { count: 1, items: [item] }, pending: { count: 0, items: [] } } },
  accounts: [{ id: accountId, name: 'Synthetic account', active: true, deleted: false, balanceClass: 'asset', opening: null, balanceCents: null, blocker: 'unconfirmed' }],
  stocks: { vaultBalanceCents: 500, investmentBalanceCents: null, loanOutstandingPrincipalCents: 300 },
  food: { limitCents: 1000, paidConsumptionCents: 100, rollsOver: false },
};

describe('monthly close preview', () => {
  it('offers a localized retry button that invokes the reload interaction', () => {
    const retry = vi.fn();
    const view = MonthlyCloseLoadError({ language: 'pt-BR', onRetry: retry });
    expect(renderToStaticMarkup(view)).toContain(translate('Monthly close preview could not be loaded. Try again.', 'pt-BR'));
    expect(renderToStaticMarkup(view)).toContain(`<button type="button" class="button button-secondary">${translate('Try again', 'pt-BR')}</button>`);
    const button = view.props.children[1];
    button.props.onClick();
    expect(retry).toHaveBeenCalledOnce();
  });

  it('separates ordinary flows, account and patrimonial stocks, and non-rolling Food budget', () => {
    const markup = renderToStaticMarkup(<MonthlyClosePreview data={preview} />);
    expect(markup).toContain('Monthly close preview');
    expect(markup).toContain('Synthetic account');
    expect(markup).toContain('Opening not confirmed');
    expect(markup).toContain('Planned');
    expect(markup).toContain('Patrimonial balances');
    expect(markup).toContain('Food does not roll over');
    expect(markup).not.toContain('Close month</button>');
  });

  it('localizes all visible preview labels in Brazilian Portuguese', () => {
    const markup = renderToStaticMarkup(<LanguageProvider initialLanguage="pt-BR"><MonthlyClosePreview data={preview} /></LanguageProvider>);
    for (const label of ['Monthly close preview', 'Opening not confirmed', 'Food does not roll over']) {
      expect(translate(label, 'pt-BR')).not.toBe(label);
      expect(markup).toContain(translate(label, 'pt-BR'));
    }
  });

  it('shows only valid decisions for planned and pending items and keeps confirm visibly unresolved', () => {
    const pending = { ...item, accountId, id: '10000000-0000-4000-8000-000000000004', description: 'Pending expense' };
    const data: MonthlyClosePreviewResponse = { ...preview, accounts: [verifiedAccount], blockers: [...preview.blockers, { kind: 'pending', transactionId: pending.id }],
      ordinary: { ...preview.ordinary, statuses: { ...preview.ordinary.statuses, pending: { count: 1, items: [pending] } } } };
    const markup = renderToStaticMarkup(<MonthlyClosePreview data={data} onDecision={vi.fn()} />);
    expect(markup).toContain('Confirm as pending');
    expect(markup).toContain('Confirming keeps this item pending and still blocks closing.');
    expect(markup).toContain('Mark paid');
    expect(markup).toContain('Settlement date');
    expect(markup).toContain('type="date"');
    expect(markup.match(/Carry to next month/g)).toHaveLength(2);
    expect(markup).not.toContain('Close month</button>');
  });

  it.each([
    ['missing', { ...item, accountId: null }, verifiedAccount, 'Choose an active account in Transactions before marking this item paid.'],
    ['inactive', { ...item, accountId }, { ...verifiedAccount, active: false }, 'Choose an active account in Transactions before marking this item paid.'],
    ['archived', { ...item, accountId }, { ...verifiedAccount, deleted: true }, 'Choose an active account in Transactions before marking this item paid.'],
    ['unconfirmed', { ...item, accountId }, { ...verifiedAccount, opening: null }, 'Confirm the account opening balance and date in Accounts before marking this item paid.'],
    ['unclassified', { ...item, accountId }, { ...verifiedAccount, balanceClass: null }, 'Review the account class and payment method in Accounts and Transactions before marking this item paid.'],
    ['card expense on asset', { ...item, accountId, paymentMethod: 'credit_card' as const }, verifiedAccount, 'Review the account class and payment method in Accounts and Transactions before marking this item paid.'],
    ['income on card', { ...item, accountId, type: 'income' as const }, { ...verifiedAccount, balanceClass: 'credit_card_liability' }, 'Review the account class and payment method in Accounts and Transactions before marking this item paid.'],
  ])('omits payment and explains how to resolve an %s account', (_name, pending, account, message) => {
    const data = { ...preview, accounts: [account], ordinary: { ...preview.ordinary,
      statuses: { ...preview.ordinary.statuses, pending: { count: 1, items: [pending] } } } };
    const markup = renderToStaticMarkup(<LanguageProvider initialLanguage="pt-BR"><MonthlyClosePreview data={data} onDecision={vi.fn()} /></LanguageProvider>);
    expect(markup).not.toContain(translate('Mark paid', 'pt-BR'));
    expect(translate(message, 'pt-BR')).not.toBe(message);
    expect(markup).toContain(translate(message, 'pt-BR'));
    expect(markup).toContain(translate('Carry to next month', 'pt-BR'));
    expect(markup).toContain(translate('Cancel item', 'pt-BR'));
  });

  it('permits only matching payment semantics on confirmed active accounts', () => {
    expect(monthlyClosePaymentIssue({ ...item, accountId }, verifiedAccount)).toBeNull();
    expect(monthlyClosePaymentIssue({ ...item, accountId, paymentMethod: 'credit_card' },
      { ...verifiedAccount, balanceClass: 'credit_card_liability' })).toBeNull();
  });

  it('validates the opening and Brazil-local today boundaries independently of browser timezone', () => {
    const now = new Date('2026-09-01T01:00:00Z');
    expect(settlementDateIssue('2026-08-01', '2026-08-01', now)).toBe('Settlement date must be after the account opening date.');
    expect(settlementDateIssue('2026-07-31', '2026-08-01', now)).toBe('Settlement date must be after the account opening date.');
    expect(settlementDateIssue('2026-09-01', '2026-08-01', now)).toBe('Settlement date cannot be in the future.');
    expect(settlementDateIssue('2026-08-31', '2026-08-01', now)).toBeNull();
    expect(settlementDateToTimestamp('2026-08-31')).toBe('2026-08-31T12:00:00.000Z');
  });

  it('localizes the decision controls and linked carryover feedback', () => {
    const markup = renderToStaticMarkup(<LanguageProvider initialLanguage="pt-BR"><MonthlyClosePreview data={preview}
      onDecision={vi.fn()} result={{ transactionId, status: 'carried_over', carryover: { id: accountId,
        childTransactionId: accountId, destinationCompetence: '2026-09', originalStatus: 'planned' } }} /></LanguageProvider>);
    for (const label of ['Confirm as pending', 'Carry to next month', 'New linked transaction', 'View destination month']) {
      expect(translate(label, 'pt-BR')).not.toBe(label);
      expect(markup).toContain(translate(label, 'pt-BR'));
    }
    expect(markup).toContain('2026-09');
    expect(markup).toContain(accountId);
  });

  it('shows a localized saving state and an actionable error without offering close', () => {
    const markup = renderToStaticMarkup(<LanguageProvider initialLanguage="pt-BR"><MonthlyClosePreview data={preview}
      onDecision={vi.fn()} busyId={transactionId}
      decisionError="The monthly close decision could not be saved. Try again." /></LanguageProvider>);
    expect(markup).toContain(translate('Saving decision…', 'pt-BR'));
    expect(markup).toContain(translate('The monthly close decision could not be saved. Try again.', 'pt-BR'));
    expect(markup).toContain('role="alert"');
    expect(markup).toContain('disabled=""');
    expect(markup).not.toContain('Close month</button>');
  });
});

describe('monthly close decision request', () => {
  it('posts only the strict decision fields and parses the linked carryover', async () => {
    const input: MonthlyCloseDecisionInput = { householdId: preview.householdId, competence: preview.competence, transactionId, action: 'carry_over' };
    const response = { transactionId, status: 'carried_over', carryover: { id: accountId,
      childTransactionId: accountId, destinationCompetence: '2026-09', originalStatus: 'planned' } };
    const fetcher = vi.fn(async () => Response.json(response));
    await expect(submitMonthlyCloseDecision(input, fetcher)).resolves.toEqual(response);
    expect(fetcher).toHaveBeenCalledWith('/api/v1/monthly-close/decisions', expect.objectContaining({ method: 'POST',
      body: JSON.stringify(input) }));
  });

  it('requires a settlement timestamp for pay and reports failed decisions', async () => {
    const input: MonthlyCloseDecisionInput = { householdId: preview.householdId, competence: preview.competence,
      transactionId, action: 'pay', settledAt: '2026-08-20T12:00:00.000Z' };
    const fetcher = vi.fn(async () => new Response(null, { status: 409 }));
    await expect(submitMonthlyCloseDecision(input, fetcher)).rejects.toThrow('Monthly close decision failed');
    expect(JSON.parse(String(fetcher.mock.calls[0]?.[1]?.body))).toEqual(input);
  });
});
