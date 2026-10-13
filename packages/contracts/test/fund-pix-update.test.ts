import { describe, expect, it } from 'vitest';

import { fundPixAdvanceUpdateSchema } from '../src/fund-pix.js';

const valid = {
  householdId: '00000000-0000-4000-8000-000000000001',
  description: 'Family advance', counterpartyName: 'Person', principalCents: 10_000,
  advanceDate: '2026-10-01', dueDate: null,
  sourceAccountId: '00000000-0000-4000-8000-000000000002',
};

describe('Fund/Pix advance update contract', () => {
  it('accepts all editable fields and an indeterminate due date', () => {
    expect(fundPixAdvanceUpdateSchema.safeParse(valid).success).toBe(true);
  });

  it('rejects invalid dates, non-positive principal, and unknown fields', () => {
    expect(fundPixAdvanceUpdateSchema.safeParse({ ...valid, advanceDate: '2026-02-30' }).success).toBe(false);
    expect(fundPixAdvanceUpdateSchema.safeParse({ ...valid, principalCents: 0 }).success).toBe(false);
    expect(fundPixAdvanceUpdateSchema.safeParse({ ...valid, status: 'cancelled' }).success).toBe(false);
  });
});
