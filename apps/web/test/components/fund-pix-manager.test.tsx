import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';

import { buildFundPixCancelPayload, eligibleFundPixAccounts, eligibleFundPixAdvanceAccounts, FundPixAdvanceForm, FundPixManager } from '../../src/components/fund-pix-manager.js';
import { LanguageProvider } from '../../src/components/language-provider.js';

describe('Loans and repayments manager', () => {
  it('keeps the receivable summary compact and moves its explanation into a help tooltip', () => {
    const markup = renderToStaticMarkup(<FundPixManager householdId="10000000-0000-4000-8000-000000000001" />);

    expect(markup).toContain('Outstanding receivables');
    expect(markup).toContain('Add a record');
    expect(markup).toContain('aria-label="About receivables"');
    expect(markup).toContain('role="tooltip"');
    expect(markup).toContain('Advances and repayments are tracked separately from common income and expenses.');
    expect(markup).not.toContain('fund-pix-total-note');
    expect(markup).not.toContain('class="resource-list fund-pix-history"');
    expect(markup).not.toContain('fund-pix-layout');
    expect(markup).not.toContain('Add a record</h2>');
    expect(markup).not.toContain('No receivables yet');
    expect(markup).not.toContain('Record an advance that has already happened.');
    expect(markup).not.toContain('Source financial account');
    expect(markup).not.toContain('Forecast');
    expect(markup).not.toContain('Account balance');
  });

  it('keeps advance entry in a modal form and requires a source account', () => {
    const markup = renderToStaticMarkup(<FundPixAdvanceForm accounts={[]} busy={false} onSubmit={() => undefined} />);

    expect(markup).toContain('Source financial account');
    expect(markup).toContain('required');
    expect(markup).toContain('No due date set');
    expect(markup).toContain('name="noDueDate"');
    expect(markup).toContain('Record money already advanced to a counterparty.');
  });

  it('prefills all advance fields in the shared edit form, including an unset due date', () => {
    const markup = renderToStaticMarkup(<FundPixAdvanceForm
      accounts={[{ id: 'account-1', name: 'Checking', active: true, balanceClass: 'asset', opening: { asOfDate: '2020-01-01' } }]}
      busy={false}
      initial={{ id: 'advance-1', description: 'School support', counterpartyName: 'Family member', principalCents: 12_500,
        outstandingCents: 12_500, advanceDate: '2026-10-04', dueDate: null, status: 'open', sourceAccountId: 'account-1',
        sourceAccountName: 'Checking', accountImpactCents: -12_500, repayments: [] }}
      onSubmit={() => undefined}
    />);

    expect(markup).toContain('value="School support"');
    expect(markup).toContain('value="Family member"');
    expect(markup).toContain('value="2026-10-04"');
    expect(markup).toContain('value="account-1" selected');
    expect(markup).toContain('name="noDueDate"');
    expect(markup).toContain('disabled=""');
  });

  it('allows linking historical advances while keeping repayment accounts snapshot-dated', () => {
    const accounts = [
      { id: 'eligible', name: 'Checking', active: true, balanceClass: 'asset' as const, opening: { asOfDate: '2026-10-01' } },
      { id: 'same-day', name: 'Same day', active: true, balanceClass: 'asset' as const, opening: { asOfDate: '2026-10-05' } },
      { id: 'unconfirmed', name: 'Unconfirmed', active: true, balanceClass: 'asset' as const, opening: null },
      { id: 'credit-card', name: 'Credit card', active: true, balanceClass: 'credit_card_liability' as const, opening: { asOfDate: '2026-10-01' } },
      { id: 'inactive', name: 'Inactive', active: false, balanceClass: 'asset' as const, opening: { asOfDate: '2026-10-01' } },
    ];

    expect(eligibleFundPixAccounts(accounts, '2026-10-05').map((account) => account.id)).toEqual(['eligible', 'same-day', 'unconfirmed']);
    expect(eligibleFundPixAdvanceAccounts(accounts).map((account) => account.id)).toEqual(['eligible', 'same-day', 'unconfirmed']);
  });

  it('renders receivable controls in Brazilian Portuguese', () => {
    const markup = renderToStaticMarkup(<LanguageProvider initialLanguage="pt-BR"><FundPixManager householdId="10000000-0000-4000-8000-000000000001" /></LanguageProvider>);
    expect(markup).not.toContain('Outstanding receivables');
    expect(markup).not.toContain('Add a record');
    expect(markup).not.toContain('Counterparty name');
  });

  it('parses positive BRL amounts into exact integer cents', async () => {
    const { parseFundPixCents } = await import('../../src/components/fund-pix-manager.js');
    expect(parseFundPixCents('12')).toBe(1200);
    expect(parseFundPixCents('12.3')).toBe(1230);
    expect(parseFundPixCents('12.34')).toBe(1234);
    expect(parseFundPixCents('12.345')).toBeUndefined();
    expect(parseFundPixCents('0')).toBeUndefined();
    expect(parseFundPixCents('1,23')).toBeUndefined();
  });

  it('includes a non-empty reason in the cancellation request payload', () => {
    expect(buildFundPixCancelPayload('10000000-0000-4000-8000-000000000001', '  Duplicate advance  ')).toEqual({
      householdId: '10000000-0000-4000-8000-000000000001',
      reason: 'Duplicate advance',
    });
    expect(buildFundPixCancelPayload('10000000-0000-4000-8000-000000000001', '   ')).toBeUndefined();
  });
});
