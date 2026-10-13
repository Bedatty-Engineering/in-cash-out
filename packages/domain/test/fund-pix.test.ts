import { describe, expect, it } from 'vitest';

import { calculateFundPixReceivable } from '../src/fund-pix.js';

describe('Fund/Pix receivable', () => {
  it('reduces principal only by actual, non-reversed repayments', () => {
    expect(calculateFundPixReceivable({
      principalCents: 10000,
      dueDate: '2026-10-10',
      asOfDate: '2026-10-10',
      repayments: [
        { amountCents: 2500, status: 'paid' },
        { amountCents: 1000, status: 'reversed' },
      ],
    })).toEqual({ outstandingCents: 7500, status: 'partially_repaid' });
  });

  it('derives overdue only after the due date while principal remains outstanding', () => {
    expect(calculateFundPixReceivable({
      principalCents: 1000, dueDate: '2026-10-10', asOfDate: '2026-10-11', repayments: [],
    })).toEqual({ outstandingCents: 1000, status: 'overdue' });
  });

  it('keeps receivables without a due date open rather than marking them overdue', () => {
    expect(calculateFundPixReceivable({
      principalCents: 1000, dueDate: null, asOfDate: '2026-10-11', repayments: [],
    })).toEqual({ outstandingCents: 1000, status: 'open' });
  });

  it('marks a fully repaid advance as repaid, even after its due date', () => {
    expect(calculateFundPixReceivable({
      principalCents: 1000,
      dueDate: '2026-10-10',
      asOfDate: '2026-10-11',
      repayments: [{ amountCents: 1000, status: 'paid' }],
    })).toEqual({ outstandingCents: 0, status: 'repaid' });
  });

  it('preserves explicit cancellation state and outstanding principal', () => {
    expect(calculateFundPixReceivable({
      principalCents: 1000, dueDate: '2026-10-10', asOfDate: '2026-10-11', repayments: [], cancelled: true,
    })).toEqual({ outstandingCents: 1000, status: 'cancelled' });
  });

  it('rejects overpayment and invalid or unsafe cent amounts', () => {
    expect(() => calculateFundPixReceivable({
      principalCents: 1000, dueDate: '2026-10-10', asOfDate: '2026-10-10',
      repayments: [{ amountCents: 1001, status: 'paid' }],
    })).toThrow(RangeError);
    expect(() => calculateFundPixReceivable({
      principalCents: Number.MAX_SAFE_INTEGER + 1, dueDate: '2026-10-10', asOfDate: '2026-10-10', repayments: [],
    })).toThrow(RangeError);
    expect(() => calculateFundPixReceivable({
      principalCents: 0, dueDate: '2026-10-10', asOfDate: '2026-10-10', repayments: [],
    })).toThrow(RangeError);
  });
});
