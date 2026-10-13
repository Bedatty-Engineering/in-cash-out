export type FundPixRepaymentStatus = 'paid' | 'reversed';
export type FundPixReceivableStatus = 'open' | 'partially_repaid' | 'repaid' | 'overdue' | 'cancelled';

export interface FundPixRepaymentAmount {
  readonly amountCents: number;
  readonly status: FundPixRepaymentStatus;
}

export interface FundPixReceivableInput {
  readonly principalCents: number;
  readonly dueDate: string | null;
  readonly asOfDate: string;
  readonly repayments: readonly FundPixRepaymentAmount[];
  readonly cancelled?: boolean;
}

export interface FundPixReceivableResult {
  readonly outstandingCents: number;
  readonly status: FundPixReceivableStatus;
}

function assertPositiveSafeCents(amountCents: number, label: string): void {
  if (!Number.isSafeInteger(amountCents) || amountCents <= 0) {
    throw new RangeError(`${label} must be a positive safe integer`);
  }
}

function assertDate(value: string, label: string): void {
  const parsed = new Date(`${value}T00:00:00.000Z`);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value) || !Number.isFinite(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== value) {
    throw new RangeError(`${label} must be a valid ISO calendar date`);
  }
}

export function calculateFundPixReceivable(input: FundPixReceivableInput): FundPixReceivableResult {
  assertPositiveSafeCents(input.principalCents, 'Fund/Pix principal');
  if (input.dueDate !== null) assertDate(input.dueDate, 'Fund/Pix due date');
  assertDate(input.asOfDate, 'Fund/Pix calculation date');

  let repaidCents = 0;
  for (const repayment of input.repayments) {
    assertPositiveSafeCents(repayment.amountCents, 'Fund/Pix repayment amount');
    if (repayment.status !== 'paid') continue;
    repaidCents += repayment.amountCents;
    if (!Number.isSafeInteger(repaidCents)) throw new RangeError('Fund/Pix repayment total exceeds the supported safe integer range');
  }

  if (repaidCents > input.principalCents) throw new RangeError('Fund/Pix repayments cannot exceed the principal');
  const outstandingCents = input.principalCents - repaidCents;
  if (input.cancelled) return { outstandingCents, status: 'cancelled' };
  if (outstandingCents === 0) return { outstandingCents, status: 'repaid' };
  if (input.dueDate !== null && input.dueDate < input.asOfDate) return { outstandingCents, status: 'overdue' };
  if (repaidCents > 0) return { outstandingCents, status: 'partially_repaid' };
  return { outstandingCents, status: 'open' };
}
