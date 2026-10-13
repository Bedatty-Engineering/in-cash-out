import { describe, expect, it } from 'vitest';

import { calculateVaultBalanceCents } from '../src/vault.js';

describe('Vault balance', () => {
  it('adds completed contributions and subtracts completed withdrawals only', () => {
    expect(calculateVaultBalanceCents([
      { direction: 'contribution', amountCents: 8000, status: 'completed' },
      { direction: 'withdrawal', amountCents: 500, status: 'completed' },
      { direction: 'contribution', amountCents: 900, status: 'planned' },
      { direction: 'withdrawal', amountCents: 200, status: 'reversed' },
      { direction: 'contribution', amountCents: 100, status: 'cancelled' },
    ])).toBe(7500);
  });

  it('rejects totals outside the safe integer range', () => {
    expect(() => calculateVaultBalanceCents([
      { direction: 'contribution', amountCents: Number.MAX_SAFE_INTEGER, status: 'completed' },
      { direction: 'contribution', amountCents: 1, status: 'completed' },
    ])).toThrow(RangeError);
  });
});
