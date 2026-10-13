export function parseIncomeCents(value: string): number | undefined {
  const match = value.trim().match(/^(\d+)(?:\.(\d{1,2}))?$/);
  if (match === null) return undefined;
  const whole = Number(match[1]);
  const cents = Number((match[2] ?? '').padEnd(2, '0'));
  const total = whole * 100 + cents;
  return Number.isSafeInteger(total) ? total : undefined;
}

export function parseOptionalIncomeCents(value: string): number | undefined {
  return value.trim() === '' ? 0 : parseIncomeCents(value);
}

export function calculateNetFromGrossAndDeductions(
  grossAmountCents: number | undefined,
  deductionsAmountCents: number | undefined,
): number | undefined {
  if (grossAmountCents === undefined || !Number.isSafeInteger(grossAmountCents) || grossAmountCents < 0) return undefined;
  const deductions = deductionsAmountCents ?? 0;
  if (!Number.isSafeInteger(deductions) || deductions < 0) return undefined;
  const netAmountCents = grossAmountCents - deductions;
  return netAmountCents < 0 ? undefined : netAmountCents;
}

export function sumDeductionItemsAmountCents(items: readonly { readonly amountCents: number }[]): number | undefined {
  if (items.some((item) => !Number.isSafeInteger(item.amountCents) || item.amountCents < 0)) return undefined;
  const total = items.reduce((sum, item) => sum + BigInt(item.amountCents), 0n);
  return total > BigInt(Number.MAX_SAFE_INTEGER) ? undefined : Number(total);
}

export function sumMonthlyIncomeCents(sources: readonly { readonly monthlyNetAmountCents: number }[]): bigint {
  return sources.reduce((total, source) => total + BigInt(source.monthlyNetAmountCents), 0n);
}

interface ConfiguredIncomeSource {
  readonly id: string;
  readonly monthlyNetAmountCents: number;
  readonly payingCompanySourceId?: string | null;
  readonly sourceKind: 'participant' | 'company';
}

export function calculateConfiguredIncomeTotals(sources: readonly ConfiguredIncomeSource[]) {
  const participants = sources.filter((source) => source.sourceKind === 'participant');
  const companies = sources.filter((source) => source.sourceKind === 'company');
  const participantTotalCents = sumMonthlyIncomeCents(participants);
  const allocatedByCompanyId = new Map<string, bigint>();
  for (const participant of participants) {
    if (participant.payingCompanySourceId === undefined || participant.payingCompanySourceId === null) continue;
    allocatedByCompanyId.set(
      participant.payingCompanySourceId,
      (allocatedByCompanyId.get(participant.payingCompanySourceId) ?? 0n) + BigInt(participant.monthlyNetAmountCents),
    );
  }

  const companyRemainderById = new Map<string, bigint>();
  for (const company of companies) {
    companyRemainderById.set(company.id, BigInt(company.monthlyNetAmountCents) - (allocatedByCompanyId.get(company.id) ?? 0n));
  }
  const companyTotalCents = [...companyRemainderById.values()].reduce((total, amount) => total + amount, 0n);
  const companyGrossTotalCents = sumMonthlyIncomeCents(companies);
  const allocatedParticipantTotalCents = [...allocatedByCompanyId.values()].reduce((total, amount) => total + amount, 0n);
  return {
    allocatedByCompanyId,
    allocatedParticipantTotalCents,
    companyGrossTotalCents,
    companyRemainderById,
    companyTotalCents,
    householdTotalCents: participantTotalCents + companyTotalCents,
    participantTotalCents,
  };
}

export function formatIncomeMoney(amountCents: bigint | number, language: 'en' | 'pt-BR' = 'en'): string {
  const exactAmount = typeof amountCents === 'bigint' ? amountCents : BigInt(amountCents);
  const isNegative = exactAmount < 0n;
  const absoluteAmount = isNegative ? -exactAmount : exactAmount;
  const wholeUnits = absoluteAmount / 100n;
  const fraction = String(absoluteAmount % 100n).padStart(2, '0');
  const locale = language === 'pt-BR' ? 'pt-BR' : 'en-BR';
  const wholeNumberFormat = new Intl.NumberFormat(locale, { maximumFractionDigits: 0 });
  const currencyFormat = new Intl.NumberFormat(locale, { currency: 'BRL', maximumFractionDigits: 0, style: 'currency' });
  const currencyParts = currencyFormat.formatToParts(wholeUnits);
  const decimalSeparator = new Intl.NumberFormat(locale).formatToParts(1.1).find((part) => part.type === 'decimal')?.value ?? ',';
  const integerPart = wholeNumberFormat.format(wholeUnits);
  const currencyPart = currencyParts.find((part) => part.type === 'currency')?.value ?? 'R$';
  return `${isNegative ? '-' : ''}${currencyPart}\u00a0${integerPart}${decimalSeparator}${fraction}`;
}
