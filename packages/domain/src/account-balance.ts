export interface AccountOpening {
  readonly asOfDate: string;
  readonly balanceCents: number;
}

export interface AccountPosting {
  readonly effectiveDate: string;
  readonly amountCents: number;
  readonly includeBeforeOpening?: boolean;
}

function validDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const parsed = new Date(`${value}T00:00:00.000Z`);
  return Number.isFinite(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
}

export function calculateAccountBalance(
  opening: AccountOpening,
  postings: readonly AccountPosting[],
  competence: string,
): number | null {
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(competence)) throw new RangeError('Invalid competence');
  if (!validDate(opening.asOfDate)) throw new RangeError('Invalid account opening date');
  if (!Number.isSafeInteger(opening.balanceCents)) throw new RangeError('Invalid account opening balance');
  const [year, month] = competence.split('-').map(Number);
  const endDate = `${competence}-${new Date(Date.UTC(year!, month!, 0)).getUTCDate().toString().padStart(2, '0')}`;
  if (opening.asOfDate > endDate) return null;

  const dailyChanges = new Map<string, bigint>();
  for (const posting of postings) {
    if (!validDate(posting.effectiveDate)) throw new RangeError('Invalid account posting date');
    if (!Number.isSafeInteger(posting.amountCents) || posting.amountCents === 0) {
      throw new RangeError('Invalid account posting amount');
    }
    if ((!posting.includeBeforeOpening && posting.effectiveDate <= opening.asOfDate) || posting.effectiveDate > endDate) continue;
    dailyChanges.set(posting.effectiveDate,
      (dailyChanges.get(posting.effectiveDate) ?? 0n) + BigInt(posting.amountCents));
  }

  let balance = BigInt(opening.balanceCents);
  for (const date of [...dailyChanges.keys()].sort()) {
    balance += dailyChanges.get(date)!;
    if (balance > BigInt(Number.MAX_SAFE_INTEGER) || balance < BigInt(Number.MIN_SAFE_INTEGER)) {
      throw new RangeError('Account balance aggregation overflow');
    }
  }
  return Number(balance);
}
