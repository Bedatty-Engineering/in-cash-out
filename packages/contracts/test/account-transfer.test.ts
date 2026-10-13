import { describe, expect, it } from 'vitest';

import { accountTransferCreateSchema } from '../src/account-transfer.js';

const sourceAccountId = '10000000-0000-4000-8000-000000000001';
const destinationAccountId = '10000000-0000-4000-8000-000000000002';
const base = {
  householdId: '10000000-0000-4000-8000-000000000003',
  kind: 'asset_transfer', status: 'paid', description: 'Move funds', amountCents: 250,
  competence: '2026-02-01', effectiveDate: '2026-02-15', sourceAccountId, destinationAccountId,
};

describe('account transfer contract', () => {
  it('requires distinct paired accounts for paid transfers and card payments', () => {
    expect(accountTransferCreateSchema.safeParse(base).success).toBe(true);
    expect(accountTransferCreateSchema.safeParse({ ...base, kind: 'card_payment' }).success).toBe(true);
    expect(accountTransferCreateSchema.safeParse({ ...base, destinationAccountId: sourceAccountId }).success).toBe(false);
    expect(accountTransferCreateSchema.safeParse({ ...base, destinationAccountId: undefined }).success).toBe(false);
    expect(accountTransferCreateSchema.safeParse({ ...base, sourceAccountId: undefined }).success).toBe(false);
  });

  it('allows an unposted planned transfer without accounts and rejects invalid dates or cents', () => {
    expect(accountTransferCreateSchema.safeParse({ ...base, status: 'planned', sourceAccountId: undefined, destinationAccountId: undefined }).success).toBe(true);
    expect(accountTransferCreateSchema.safeParse({ ...base, effectiveDate: '0000-02-15' }).success).toBe(false);
    expect(accountTransferCreateSchema.safeParse({ ...base, amountCents: 0 }).success).toBe(false);
  });
});
