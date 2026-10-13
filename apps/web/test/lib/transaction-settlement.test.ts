import { describe, expect, it } from 'vitest';

import { eligibleSettlementAccounts, requiresSettlementAccount } from '../../src/lib/transaction-settlement';

const account = {
  active: true,
  balanceClass: 'asset' as const,
  id: 'account-1',
  name: 'Conta principal',
  opening: { asOfDate: '2020-01-01' },
};

describe('transaction settlement account selection', () => {
  it('requires choosing an eligible account when a pending transaction has none', () => {
    const transaction = { accountId: null, paymentMethod: null, type: 'expense' };
    expect(requiresSettlementAccount(transaction, [account])).toBe(true);
    expect(eligibleSettlementAccounts(transaction, [account])).toEqual([account]);
  });

  it('only offers active, opened accounts with the matching class', () => {
    const transaction = { accountId: null, paymentMethod: 'credit_card', type: 'expense' };
    const card = { ...account, id: 'card', balanceClass: 'credit_card_liability' as const };
    expect(eligibleSettlementAccounts(transaction, [account, card])).toEqual([card]);
  });

  it('requires account setup when no eligible account exists', () => {
    const transaction = { accountId: null, paymentMethod: null, type: 'expense' };
    expect(eligibleSettlementAccounts(transaction, [{ ...account, opening: null }])).toEqual([]);
    expect(requiresSettlementAccount(transaction, [{ ...account, active: false }])).toBe(true);
  });
});
