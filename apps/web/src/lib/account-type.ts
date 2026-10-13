export const ACCOUNT_TYPES = [
  { value: 'checking_account', label: 'Checking account', balanceClass: 'asset' },
  { value: 'savings_account', label: 'Savings account', balanceClass: 'asset' },
  { value: 'cash', label: 'Cash', balanceClass: 'asset' },
  { value: 'food_benefit_card', label: 'Food benefit card', balanceClass: 'asset' },
  { value: 'digital_wallet', label: 'Digital wallet', balanceClass: 'asset' },
  { value: 'credit_card', label: 'Credit card', balanceClass: 'credit_card_liability' },
  { value: 'other_asset_account', label: 'Other asset account', balanceClass: 'asset' },
] as const;

export type AccountType = (typeof ACCOUNT_TYPES)[number]['value'];
export type AccountBalanceClass = (typeof ACCOUNT_TYPES)[number]['balanceClass'];

export function accountTypeDefinition(value: string) {
  return ACCOUNT_TYPES.find((accountType) => accountType.value === value);
}

export function accountBalanceClassForType(value: string): AccountBalanceClass | undefined {
  return accountTypeDefinition(value)?.balanceClass;
}

export function accountTypesForBalanceClass(balanceClass: AccountBalanceClass) {
  return ACCOUNT_TYPES.filter((accountType) => accountType.balanceClass === balanceClass);
}

export function accountTypeDisplayName(value: string, translate: (key: string) => string): string {
  const definition = accountTypeDefinition(value);
  return definition === undefined ? value : translate(definition.label);
}
