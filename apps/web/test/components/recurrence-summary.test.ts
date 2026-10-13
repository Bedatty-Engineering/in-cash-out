import { describe, expect, it } from 'vitest';

import { sumActiveRecurrenceAmounts } from '../../src/components/recurrence-summary.js';

describe('recurrence summary', () => {
  it('sums amounts from active rules only', () => {
    expect(sumActiveRecurrenceAmounts([
      { amountCents: 11000, status: 'active' },
      { amountCents: 28569, status: 'active' },
      { amountCents: 9999, status: 'paused' },
    ])).toBe(39569);
  });

  it('returns zero when there are no active rules', () => {
    expect(sumActiveRecurrenceAmounts([{ amountCents: 100, status: 'paused' }])).toBe(0);
  });
});
