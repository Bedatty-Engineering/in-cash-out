export function sumActiveRecurrenceAmounts(rules: readonly { readonly amountCents: number; readonly status: string }[]): number {
  return rules.reduce((total, rule) => rule.status === 'active' ? total + rule.amountCents : total, 0);
}
