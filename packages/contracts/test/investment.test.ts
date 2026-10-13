import { describe, expect, it } from 'vitest';

import {
  investmentOpeningCreateSchema,
  investmentMovementCreateSchema,
  investmentMovementReverseSchema,
  investmentMovementCompleteSchema,
  investmentListQuerySchema,
} from '../src/investment.js';

const householdId = '10000000-0000-4000-8000-000000000001';
const accountId = '10000000-0000-4000-8000-000000000002';

function brazilToday(): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo' }).format(new Date());
}

function nextDate(date: string): string {
  const next = new Date(`${date}T00:00:00.000Z`);
  next.setUTCDate(next.getUTCDate() + 1);
  return next.toISOString().slice(0, 10);
}

describe('investment contracts', () => {
  it('accepts Brazil-local today and rejects future opening and movement dates', () => {
    const today = brazilToday();
    const tomorrow = nextDate(today);
    expect(investmentOpeningCreateSchema.safeParse({ householdId, asOfDate: today, balanceCents: 0 }).success).toBe(true);
    expect(investmentOpeningCreateSchema.safeParse({ householdId, asOfDate: tomorrow, balanceCents: 0 }).success).toBe(false);

    const movement = { householdId, amountCents: 100, reason: 'Investment purchase', investmentName: 'Treasury bond', sourceAccountId: accountId };
    expect(investmentMovementCreateSchema.safeParse({ ...movement, kind: 'contribution', movementDate: today }).success).toBe(true);
    expect(investmentMovementCreateSchema.safeParse({ ...movement, kind: 'contribution', movementDate: tomorrow }).success).toBe(false);
  });

  it('accepts one dated nonnegative opening and rejects invalid cents or dates', () => {
    expect(investmentOpeningCreateSchema.safeParse({ householdId, asOfDate: '2026-02-28', balanceCents: 0 }).success).toBe(true);
    for (const opening of [
      { householdId, asOfDate: '2026-02-29', balanceCents: 0 },
      { householdId, asOfDate: '2026-02-28', balanceCents: -1 },
      { householdId, asOfDate: '2026-02-28', balanceCents: Number.MAX_SAFE_INTEGER + 1 },
    ]) expect(investmentOpeningCreateSchema.safeParse(opening).success).toBe(false);
  });

  it('requires named, sourced positive contributions', () => {
    const valid = { householdId, kind: 'contribution', amountCents: 100, movementDate: '2026-03-01', reason: 'Investment purchase', investmentName: 'Treasury bond', sourceAccountId: accountId };
    expect(investmentMovementCreateSchema.safeParse(valid).success).toBe(true);
    for (const invalid of [
      { ...valid, investmentName: ' ' },
      { ...valid, sourceAccountId: undefined },
      { ...valid, amountCents: -1 },
      { ...valid, reason: ' ' },
      { ...valid, destinationAccountId: accountId },
    ]) expect(investmentMovementCreateSchema.safeParse(invalid).success).toBe(false);
  });

  it('accepts planned contributions without an account and requires an account when completed', () => {
    const planned = { householdId, kind: 'contribution', amountCents: 100, movementDate: '2026-03-01', reason: 'Deposit', investmentName: 'Treasury bond', status: 'planned' };
    expect(investmentMovementCreateSchema.safeParse(planned).success).toBe(true);
    expect(investmentMovementCreateSchema.safeParse({ ...planned, status: 'completed' }).success).toBe(false);
    expect(investmentMovementCompleteSchema.safeParse({ householdId, accountId }).success).toBe(true);
    expect(investmentMovementCompleteSchema.safeParse({ householdId, unexpected: true }).success).toBe(false);
  });

  it('requires a destination for withdrawals and no account or name for adjustments', () => {
    const base = { householdId, amountCents: 100, movementDate: '2026-03-01', reason: 'Correction' };
    expect(investmentMovementCreateSchema.safeParse({ ...base, kind: 'withdrawal', destinationAccountId: accountId }).success).toBe(true);
    expect(investmentMovementCreateSchema.safeParse({ ...base, kind: 'withdrawal' }).success).toBe(false);
    expect(investmentMovementCreateSchema.safeParse({ ...base, kind: 'valuation_adjustment', amountCents: -100 }).success).toBe(true);
    for (const invalid of [
      { ...base, kind: 'valuation_adjustment', amountCents: 0 },
      { ...base, kind: 'valuation_adjustment', sourceAccountId: accountId },
      { ...base, kind: 'valuation_adjustment', investmentName: 'Bond' },
    ]) expect(investmentMovementCreateSchema.safeParse(invalid).success).toBe(false);
  });

  it('requires a reversal reason and paired bounded pagination cursors', () => {
    expect(investmentMovementReverseSchema.safeParse({ householdId, reason: 'Duplicate booking' }).success).toBe(true);
    expect(investmentMovementReverseSchema.safeParse({ householdId, reason: ' ' }).success).toBe(false);
    expect(investmentListQuerySchema.safeParse({ householdId }).success).toBe(true);
    expect(investmentListQuerySchema.safeParse({ householdId, cursorId: accountId }).success).toBe(false);
    expect(investmentListQuerySchema.safeParse({ householdId, limit: 51 }).success).toBe(false);
  });
});
