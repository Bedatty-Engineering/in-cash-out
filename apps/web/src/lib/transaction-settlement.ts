export interface SettlementAccount {
  readonly active: boolean;
  readonly balanceClass: 'asset' | 'credit_card_liability' | null;
  readonly id: string;
  readonly name: string;
  readonly opening: { readonly asOfDate: string } | null;
}

export interface SettlementTransaction {
  readonly accountId: string | null;
  readonly paymentMethod: string | null;
  readonly type: string;
}

function brazilToday(): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo' }).format(new Date());
}

export function eligibleSettlementAccounts(
  transaction: SettlementTransaction,
  accounts: readonly SettlementAccount[],
): readonly SettlementAccount[] {
  const expectedClass = transaction.type === 'expense' && transaction.paymentMethod === 'credit_card'
    ? 'credit_card_liability'
    : 'asset';
  return accounts.filter((account) => account.active
    && account.balanceClass === expectedClass
    && account.opening !== null
    && account.opening.asOfDate < brazilToday());
}

export function requiresSettlementAccount(
  transaction: SettlementTransaction,
  accounts: readonly SettlementAccount[],
): boolean {
  return !eligibleSettlementAccounts(transaction, accounts).some((account) => account.id === transaction.accountId);
}
