import { describe, expect, it } from 'vitest';

import {
  allocateInstallmentAmounts,
  allocateRemainingInstallmentAmounts,
  generateInstallmentDueDates,
  getFutureUnpaidInstallmentNumbers,
} from '../src/installment.js';

describe('allocateInstallmentAmounts', () => {
  it('splits a total into equal cents and assigns the remainder to the final installment', () => {
    expect(allocateInstallmentAmounts(100, 3)).toEqual([33, 33, 34]);
  });

  it('keeps every installment equal when there is no remainder', () => {
    expect(allocateInstallmentAmounts(120, 3)).toEqual([40, 40, 40]);
  });

  it('rejects non-positive totals and installment counts', () => {
    expect(() => allocateInstallmentAmounts(0, 3)).toThrow();
    expect(() => allocateInstallmentAmounts(100, 0)).toThrow();
  });

  it('rejects plans that would create a zero-cent installment', () => {
    expect(() => allocateInstallmentAmounts(1, 2)).toThrow(
      'totalAmountCents must be at least installmentCount',
    );
  });
});

describe('allocateRemainingInstallmentAmounts', () => {
  it('distributes the total remaining after preserved amounts with the cent remainder last', () => {
    expect(allocateRemainingInstallmentAmounts(100, [40], 2)).toEqual([30, 30]);
    expect(allocateRemainingInstallmentAmounts(101, [40], 2)).toEqual([30, 31]);
  });

  it('rejects totals that cannot keep every eligible installment positive', () => {
    expect(() => allocateRemainingInstallmentAmounts(42, [40], 3)).toThrow();
    expect(() => allocateRemainingInstallmentAmounts(100, [40], 0)).toThrow();
  });
});

describe('generateInstallmentDueDates', () => {
  it('preserves the first due-date anchor through short and leap-year months', () => {
    expect(generateInstallmentDueDates('2024-01-31', 5)).toEqual([
      '2024-01-31',
      '2024-02-29',
      '2024-03-31',
      '2024-04-30',
      '2024-05-31',
    ]);
    expect(generateInstallmentDueDates('2026-01-31', 5)).toEqual([
      '2026-01-31',
      '2026-02-28',
      '2026-03-31',
      '2026-04-30',
      '2026-05-31',
    ]);
  });
});

describe('getFutureUnpaidInstallmentNumbers', () => {
  it('selects only future unpaid installments and preserves their original numbers', () => {
    expect(
      getFutureUnpaidInstallmentNumbers(
        [
          { number: 1, dueDate: '2026-09-01', isPaid: true },
          { number: 2, dueDate: '2026-10-01', isPaid: false },
          { number: 3, dueDate: '2026-11-01', isPaid: false },
          { number: 4, dueDate: '2026-09-25', isPaid: false },
        ],
        '2026-09-25',
      ),
    ).toEqual([2, 3]);
  });
});
