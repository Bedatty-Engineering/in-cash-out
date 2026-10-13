import { describe, expect, it } from 'vitest';

import {
  recurrenceRuleCreateSchema,
  recurrenceRuleListQuerySchema,
  recurrenceRuleUpdateSchema,
} from '../src/recurrence.js';

const validRule = {
  householdId: '10000000-0000-4000-8000-000000000001',
  description: 'Sample monthly expense',
  transactionType: 'expense',
  amountCents: 12_345,
  responsibleParty: 'shared',
  intervalUnit: 'month',
  intervalCount: 1,
  startDate: '2026-01-31',
  endDate: null,
  amountMode: 'fixed',
};

describe('recurrence rule contracts', () => {
  it('accepts approved calendar units and an optional inclusive end date', () => {
    expect(recurrenceRuleCreateSchema.safeParse(validRule).success).toBe(true);
    expect(recurrenceRuleCreateSchema.safeParse({
      ...validRule,
      intervalUnit: 'day',
      intervalCount: 14,
      endDate: '2026-12-31',
    }).success).toBe(true);
  });

  it('rejects invalid amounts, intervals, and reversed date bounds', () => {
    expect(recurrenceRuleCreateSchema.safeParse({ ...validRule, amountCents: 0 }).success).toBe(false);
    expect(recurrenceRuleCreateSchema.safeParse({ ...validRule, intervalCount: 0 }).success).toBe(false);
    expect(recurrenceRuleCreateSchema.safeParse({ ...validRule, endDate: '2025-12-31' }).success).toBe(false);
  });

  it('accepts a due day without requiring a one-time calendar date', () => {
    expect(recurrenceRuleCreateSchema.safeParse({ ...validRule, startDate: undefined, dueDay: 15 }).success).toBe(true);
    expect(recurrenceRuleCreateSchema.safeParse({ ...validRule, startDate: undefined, dueDay: 32 }).success).toBe(false);
  });

  it('supports variable expenses estimated at zero from the recent monthly average', () => {
    expect(recurrenceRuleCreateSchema.safeParse({
      ...validRule,
      amountMode: 'average',
      amountCents: 0,
    }).success).toBe(true);
    expect(recurrenceRuleCreateSchema.safeParse({
      ...validRule,
      amountMode: 'average',
      amountCents: 12_345,
    }).success).toBe(false);
    expect(recurrenceRuleCreateSchema.safeParse({ ...validRule, transactionType: 'income' }).success).toBe(false);
  });

  it('requires at least one valid field for a rule update', () => {
    expect(recurrenceRuleUpdateSchema.safeParse({}).success).toBe(false);
    expect(recurrenceRuleUpdateSchema.safeParse({ description: 'Updated sample expense' }).success).toBe(false);
    expect(recurrenceRuleUpdateSchema.safeParse({ description: 'Updated sample expense', editScope: 'series' }).success).toBe(true);
  });

  it('requires a target occurrence for one-occurrence edits and excludes schedule fields', () => {
    const occurrenceId = '20000000-0000-4000-8000-000000000001';
    expect(recurrenceRuleUpdateSchema.safeParse({ editScope: 'occurrence', description: 'One-time adjustment' }).success).toBe(false);
    expect(recurrenceRuleUpdateSchema.safeParse({ editScope: 'occurrence', occurrenceId, description: 'One-time adjustment', accountingPeriod: '2031-04' }).success).toBe(true);
    expect(recurrenceRuleUpdateSchema.safeParse({ editScope: 'occurrence', occurrenceId, intervalCount: 2 }).success).toBe(false);
    expect(recurrenceRuleUpdateSchema.safeParse({ editScope: 'series', intervalCount: 2 }).success).toBe(true);
    expect(recurrenceRuleUpdateSchema.safeParse({ editScope: 'series', dueDay: 10 }).success).toBe(true);
    expect(recurrenceRuleUpdateSchema.safeParse({ editScope: 'occurrence', occurrenceId, dueDay: 10 }).success).toBe(false);
    expect(recurrenceRuleUpdateSchema.safeParse({ editScope: 'series', accountingPeriod: '2031-04' }).success).toBe(false);
    expect(recurrenceRuleUpdateSchema.safeParse({ editScope: 'series', amountMode: 'average', amountCents: 0 }).success).toBe(true);
    expect(recurrenceRuleUpdateSchema.safeParse({ editScope: 'occurrence', occurrenceId, amountCents: 0 }).success).toBe(false);
  });

  it('validates household-scoped status filters', () => {
    const householdId = validRule.householdId;
    expect(recurrenceRuleListQuerySchema.safeParse({ householdId, status: 'paused' }).success).toBe(true);
    expect(recurrenceRuleListQuerySchema.safeParse({ householdId, status: 'deleted' }).success).toBe(false);
  });
});
