import { describe, expect, it } from 'vitest';

import { installmentPlanCreateSchema } from '../src/installment-plan.js';

const validPlan = {
  householdId: '10000000-0000-4000-8000-000000000001',
  description: 'Sample appliance purchase',
  totalAmountCents: 100,
  installmentCount: 3,
  purchaseDate: '2026-01-10',
  firstDueDate: '2026-01-31',
  responsibleParty: 'shared',
  initialStatus: 'pending',
};

describe('installment plan contract', () => {
  it('accepts an installment plan with approved allocation and anchor inputs', () => {
    expect(installmentPlanCreateSchema.safeParse(validPlan).success).toBe(true);
  });

  it('requires a positive amount for every installment and a valid anchored date', () => {
    expect(installmentPlanCreateSchema.safeParse({ ...validPlan, totalAmountCents: 2 }).success).toBe(false);
    expect(installmentPlanCreateSchema.safeParse({ ...validPlan, firstDueDate: '2026-02-30' }).success).toBe(false);
  });

  it('requires an explicit initial status and rejects unsupported fields', () => {
    const { initialStatus: _initialStatus, ...missingStatus } = validPlan;
    expect(installmentPlanCreateSchema.safeParse(missingStatus).success).toBe(false);
    expect(installmentPlanCreateSchema.safeParse({ ...validPlan, status: 'paid' }).success).toBe(false);
  });
});
