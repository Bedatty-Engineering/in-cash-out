import { describe, expect, it } from 'vitest';

import { fundPixAdvanceCreateSchema, fundPixAuditQuerySchema, fundPixListQuerySchema, fundPixRepaymentCreateSchema, fundPixRepaymentReverseSchema } from '../src/fund-pix.js';

const householdId = '00000000-0000-4000-8000-000000000001';
const accountId = '00000000-0000-4000-8000-000000000002';

describe('Fund/Pix contracts', () => {
  it('requires the source account and positive safe principal for an actual advance', () => {
    const valid = { householdId, description: 'Emergency advance', counterpartyName: 'Alex', principalCents: 10000, advanceDate: '2026-10-01', dueDate: '2026-10-20', sourceAccountId: accountId };
    expect(fundPixAdvanceCreateSchema.safeParse(valid).success).toBe(true);
    expect(fundPixAdvanceCreateSchema.safeParse({ ...valid, dueDate: null }).success).toBe(true);
    expect(fundPixAdvanceCreateSchema.safeParse({ ...valid, sourceAccountId: undefined }).success).toBe(false);
    expect(fundPixAdvanceCreateSchema.safeParse({ ...valid, principalCents: Number.MAX_SAFE_INTEGER + 1 }).success).toBe(false);
  });

  it('requires actual repayment settlement date and destination account', () => {
    const valid = { householdId, amountCents: 2500, paidAt: '2026-10-05', destinationAccountId: accountId };
    expect(fundPixRepaymentCreateSchema.safeParse(valid).success).toBe(true);
    expect(fundPixRepaymentCreateSchema.safeParse({ ...valid, destinationAccountId: undefined }).success).toBe(false);
    expect(fundPixRepaymentCreateSchema.safeParse({ ...valid, amountCents: 0 }).success).toBe(false);
  });

  it('requires a reason when reversing a received repayment', () => {
    expect(fundPixRepaymentReverseSchema.safeParse({ householdId, reason: 'Duplicate receipt' }).success).toBe(true);
    expect(fundPixRepaymentReverseSchema.safeParse({ householdId, reason: ' ' }).success).toBe(false);
  });

  it('requires pagination cursors to be provided together', () => {
    expect(fundPixListQuerySchema.safeParse({ householdId, cursorId: accountId }).success).toBe(false);
    expect(fundPixAuditQuerySchema.safeParse({ householdId, cursorCreatedAt: '2026-10-01T12:00:00Z' }).success).toBe(false);
    expect(fundPixListQuerySchema.safeParse({ householdId }).success).toBe(true);
  });
});
