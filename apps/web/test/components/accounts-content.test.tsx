import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';

import { AccountsContent, AccountsOverview, currentBrazilMonth, transfersForAccountMonth } from '../../src/app/(protected)/accounts/page.js';
import { AppDialog } from '../../src/components/app-dialog.js';
import { AccountEditForm } from '../../src/components/account-edit-form.js';
import { accountTypesForBalanceClass } from '../../src/lib/account-type.js';
import { formatCurrency } from '../../src/lib/language.js';

describe('household Accounts section', () => {
  it('filters linked transfers by the selected month while leaving an empty month as all history', () => {
    const transfers = [
      { id: 'october', kind: 'asset_transfer' as const, description: 'October transfer', amountCents: 100, effectiveDate: '2026-10-08', status: 'paid' as const, sourceAccountId: 'source', destinationAccountId: 'target' },
      { id: 'november', kind: 'asset_transfer' as const, description: 'November transfer', amountCents: 100, effectiveDate: '2026-11-08', status: 'paid' as const, sourceAccountId: 'source', destinationAccountId: 'target' },
    ];

    expect(transfersForAccountMonth(transfers, 'source', '2026-10').map((transfer) => transfer.id)).toEqual(['october']);
    expect(transfersForAccountMonth(transfers, 'source', '').map((transfer) => transfer.id)).toEqual(['october', 'november']);
    expect(transfersForAccountMonth(transfers, 'other', '').map((transfer) => transfer.id)).toEqual([]);
  });

  it('does not show account-entry forms while accounts are loading', () => {
    const markup = renderToStaticMarkup(<AccountsContent householdId="10000000-0000-4000-8000-000000000001" />);

    expect(markup).toContain('Loading accounts');
    expect(markup).not.toContain('aria-hidden="true">+</span>');
    expect(markup).not.toContain('name="openingBalance"');
    expect(markup).not.toContain('name="balanceClass"');
  });

  it('uses an income-style summary and grouped account cards without plus glyphs', () => {
    const markup = renderToStaticMarkup(<AccountsOverview householdId="10000000-0000-4000-8000-000000000001" accounts={[
      { id: 'asset-1', name: 'Main account', type: 'checking_account', balanceClass: 'asset', currentBalanceCents: 120000, opening: { asOfDate: '2026-10-01', balanceCents: 125000 }, active: true },
      { id: 'card-1', name: 'Credit card', type: 'credit_card', balanceClass: 'credit_card_liability', currentBalanceCents: null, opening: null, active: false },
    ]} transfers={[]} onEditTransfer={() => undefined} onReverseTransfer={() => undefined} onDeleteTransfer={() => undefined} onAdd={() => undefined} onAddTransfer={() => undefined} onAddManualMovement={() => undefined} onConfirmOpening={() => undefined} onEdit={() => undefined} onUpdate={() => undefined} onRemove={() => undefined} />);

    expect(markup).toContain('Registered accounts');
    expect(markup).toContain(formatCurrency(120000, 'en'));
    expect(markup).toContain('Movements');
    expect(markup).toContain('class="account-list-heading"');
    expect(markup).toContain('class="button button-primary"');
    expect(markup).toContain('Accounts &amp; wallets');
    expect(markup).toContain('Credit cards');
    expect(markup).toContain('aria-label="Edit Main account"');
    expect(markup).toContain('aria-label="About account balances"');
    expect(markup).toContain('role="tooltip"');
    expect(markup).toContain('The opening balance is an end-of-day snapshot.');
    expect(markup).toContain('class="button button-danger"');
    expect(markup).toContain('class="action-menu"');
    expect(markup).toContain('More actions');
    expect(markup).not.toContain('aria-hidden="true">+</span>');
  });

  it('hides empty account groups so the active group can use the available width', () => {
    const markup = renderToStaticMarkup(<AccountsOverview householdId="10000000-0000-4000-8000-000000000001" accounts={[
      { id: 'asset-1', name: 'Main account', type: 'checking_account', balanceClass: 'asset', currentBalanceCents: 125000, opening: { asOfDate: '2026-10-01', balanceCents: 125000 }, active: true },
    ]} transfers={[]} onEditTransfer={() => undefined} onReverseTransfer={() => undefined} onDeleteTransfer={() => undefined} onAdd={() => undefined} onAddTransfer={() => undefined} onAddManualMovement={() => undefined} onConfirmOpening={() => undefined} onEdit={() => undefined} onUpdate={() => undefined} onRemove={() => undefined} />);

    expect(markup).toContain('Accounts &amp; wallets');
    expect(markup).not.toContain('aria-label="Credit cards"');
    expect(markup).not.toContain('aria-label="Accounts to set up"');
  });

  it('places new transfer beside account creation in the section actions', () => {
    const markup = renderToStaticMarkup(<AccountsOverview householdId="10000000-0000-4000-8000-000000000001" accounts={[]} transfers={[]} onEditTransfer={() => undefined} onReverseTransfer={() => undefined} onDeleteTransfer={() => undefined} onAdd={() => undefined} onAddTransfer={() => undefined} onAddManualMovement={() => undefined} onConfirmOpening={() => undefined} onEdit={() => undefined} onUpdate={() => undefined} onRemove={() => undefined} />);

    const actions = markup.match(/<header class="account-list-heading">([\s\S]*?)<\/header>/)?.[1] ?? '';
    expect(actions).toContain('Add an account');
    expect(actions).toContain('New transfer');
    expect(actions).toContain('class="button button-secondary"');
  });

  it('shows each transfer under both related accounts with an edit action', () => {
    const transfer = { id: 'transfer-1', kind: 'asset_transfer' as const, description: 'Distribution', amountCents: 125000,
      effectiveDate: '2026-10-08', status: 'paid' as const, sourceAccountId: 'asset-1', destinationAccountId: 'asset-2' };
    const markup = renderToStaticMarkup(<AccountsOverview householdId="10000000-0000-4000-8000-000000000001" accounts={[
      { id: 'asset-1', name: 'Nubank PJ', type: 'checking_account', balanceClass: 'asset', currentBalanceCents: 200000, opening: { asOfDate: '2026-10-01', balanceCents: 200000 }, active: true },
      { id: 'asset-2', name: 'Itau Lucas', type: 'checking_account', balanceClass: 'asset', currentBalanceCents: 100000, opening: { asOfDate: '2026-10-01', balanceCents: 100000 }, active: true },
    ]} transfers={[transfer]} onEditTransfer={() => undefined} onReverseTransfer={() => undefined} onDeleteTransfer={() => undefined} onAdd={() => undefined} onAddTransfer={() => undefined} onAddManualMovement={() => undefined} onConfirmOpening={() => undefined} onEdit={() => undefined} onUpdate={() => undefined} onRemove={() => undefined} />);

    expect(markup.match(/Distribution/g)).toHaveLength(2);
    expect(markup).toContain('Sent to Itau Lucas');
    expect(markup).toContain('Received from Nubank PJ');
    expect(markup).toContain('Edit transfer');
    expect(markup.match(/Delete transfer/g)).toHaveLength(2);
    expect(markup).toContain('Audit trail');
    expect(markup).toContain('Transferred');
    expect(markup).toContain('Transfer month');
    expect(markup.match(/Transfers for this account/g)).toHaveLength(2);
    expect(markup.match(/<summary>Transfers \(1\)<\/summary>/g)).toHaveLength(2);
    expect(markup.match(/class="account-transfer-month-filter"/g)).toHaveLength(2);
    expect(markup).toContain(`value="${currentBrazilMonth()}"`);
    expect(markup).not.toMatch(/class="account-list-actions"><label class="account-transfer-month-filter"/);
  });

  it('renders an edit form without exposing the internal balance class', () => {
    const markup = renderToStaticMarkup(<AppDialog onClose={() => undefined} title="Edit account"><AccountEditForm account={{ id: 'account-1', name: 'Main account', type: 'checking_account', balanceClass: 'asset', openingConfirmed: true }} householdId="household-1" onSaved={() => undefined} /></AppDialog>);

    expect(markup).toContain('Save changes');
    expect(markup).toContain('class="icon-button icon-button-danger"');
    expect(markup).toContain('Main account');
    expect(markup).not.toContain('Balance class');
    expect(markup).not.toContain('name="balanceClass"');
  });

  it('limits type changes to the established account balance behavior after opening confirmation', () => {
    expect(accountTypesForBalanceClass('asset').map((item) => item.value)).toContain('savings_account');
    expect(accountTypesForBalanceClass('asset').map((item) => item.value)).not.toContain('credit_card');
    expect(accountTypesForBalanceClass('credit_card_liability').map((item) => item.value)).toEqual(['credit_card']);
  });
});
