import { describe, expect, it } from 'vitest';

import { accountManualMovementCreateSchema } from '../src/account.js';

describe('account manual movement contract', () => {
  it('accepts a dated increase or decrease with a positive amount', () => {
    expect(accountManualMovementCreateSchema.safeParse({
      householdId: '22222222-2222-4222-8222-222222222222',
      kind: 'increase', amountCents: 100, effectiveDate: '2026-10-05', description: 'Cash deposit',
    }).success).toBe(true);
    expect(accountManualMovementCreateSchema.safeParse({
      householdId: '22222222-2222-4222-8222-222222222222',
      kind: 'decrease', amountCents: 100, effectiveDate: '2026-10-05', description: 'Cash withdrawal',
    }).success).toBe(true);
  });

  it('rejects zero/negative amounts, invalid dates, and missing descriptions', () => {
    const base = { householdId: '22222222-2222-4222-8222-222222222222', kind: 'increase', amountCents: 100, effectiveDate: '2026-10-05', description: 'Cash deposit' };
    expect(accountManualMovementCreateSchema.safeParse({ ...base, amountCents: 0 }).success).toBe(false);
    expect(accountManualMovementCreateSchema.safeParse({ ...base, amountCents: -100 }).success).toBe(false);
    expect(accountManualMovementCreateSchema.safeParse({ ...base, effectiveDate: '2026-02-30' }).success).toBe(false);
    expect(accountManualMovementCreateSchema.safeParse({ ...base, description: '' }).success).toBe(false);
  });
});
