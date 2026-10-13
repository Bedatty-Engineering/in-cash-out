import { describe, expect, it } from 'vitest';

import { vaultMovementCreateSchema } from '../src/vault.js';

const householdId = '00000000-0000-4000-8000-000000000001';
const accountId = '00000000-0000-4000-8000-000000000002';

describe('Vault movement contract', () => {
  it('allows a planned movement without an account', () => {
    expect(vaultMovementCreateSchema.safeParse({
      householdId, description: 'Monthly contribution', direction: 'contribution',
      amountCents: 1000, movementDate: '2026-10-01', status: 'planned',
    }).success).toBe(true);
  });

  it('requires an account for a completed movement', () => {
    expect(vaultMovementCreateSchema.safeParse({
      householdId, description: 'Monthly contribution', direction: 'contribution',
      amountCents: 1000, movementDate: '2026-10-01', status: 'completed',
    }).success).toBe(false);
    expect(vaultMovementCreateSchema.safeParse({
      householdId, description: 'Monthly contribution', direction: 'contribution',
      amountCents: 1000, movementDate: '2026-10-01', status: 'completed', accountId,
    }).success).toBe(true);
  });
});
