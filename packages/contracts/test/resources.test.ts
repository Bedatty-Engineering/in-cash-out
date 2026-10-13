import { describe, expect, it } from 'vitest';

import { accountCreateSchema, accountOpeningSchema, accountQuerySchema, accountUpdateSchema } from '../src/account.js';
import { categoryCreateSchema, categoryQuerySchema, categoryUpdateSchema } from '../src/category.js';

const householdId = '10000000-0000-4000-8000-000000000001';

describe('account contracts', () => {
  it('accepts only supported balance classes and a dated opening confirmation', () => {
    expect(accountCreateSchema.safeParse({ householdId, name: 'Cash', type: 'checking', balanceClass: 'asset' }).success).toBe(true);
    expect(accountCreateSchema.safeParse({ householdId, name: 'Card', type: 'credit card', balanceClass: 'credit_card_liability' }).success).toBe(true);
    expect(accountCreateSchema.safeParse({ householdId, name: 'Cash', type: 'checking', balanceClass: 'other' }).success).toBe(false);
    expect(accountOpeningSchema.safeParse({ balanceCents: 0, asOfDate: '2026-09-28' }).success).toBe(true);
    expect(accountOpeningSchema.safeParse({ balanceCents: 1.5, asOfDate: '2026-09-28' }).success).toBe(false);
    expect(accountOpeningSchema.safeParse({ balanceCents: 0, asOfDate: '2026-02-30' }).success).toBe(false);
    expect(accountOpeningSchema.safeParse({ balanceCents: 0, asOfDate: '0000-01-01' }).success).toBe(false);
  });

  it('keeps account labels independent and rejects undated opening amounts on creation', () => {
    expect(accountCreateSchema.parse({ householdId, name: 'Sample account', type: 'unclassified local type' })).toMatchObject({ type: 'unclassified local type' });
    expect(accountCreateSchema.safeParse({ householdId, name: 'Sample account', openingBalanceCents: -500, type: 'checking' }).success).toBe(false);
  });

  it('rejects unsafe amounts, empty names, and unbounded pagination', () => {
    expect(accountCreateSchema.safeParse({ householdId, name: ' ', type: 'checking' }).success).toBe(false);
    expect(accountOpeningSchema.safeParse({ balanceCents: Number.MAX_SAFE_INTEGER + 1, asOfDate: '2026-09-28' }).success).toBe(false);
    expect(accountQuerySchema.safeParse({ householdId, limit: 101 }).success).toBe(false);
    expect(accountUpdateSchema.safeParse({}).success).toBe(false);
  });
});

describe('category contracts', () => {
  it('accepts an optional same-household parent reference without type compatibility assumptions', () => {
    const categoryId = '20000000-0000-4000-8000-000000000001';
    expect(categoryCreateSchema.parse({ householdId, name: 'Sample child category', parentCategoryId: categoryId, type: 'unclassified local type' })).toMatchObject({ parentCategoryId: categoryId });
  });

  it('rejects invalid identifiers, empty labels, and unbounded pagination', () => {
    expect(categoryCreateSchema.safeParse({ householdId, name: '', type: 'expense' }).success).toBe(false);
    expect(categoryCreateSchema.safeParse({ householdId, name: 'Category', parentCategoryId: 'not-a-uuid', type: 'expense' }).success).toBe(false);
    expect(categoryQuerySchema.safeParse({ householdId, offset: 10_001 }).success).toBe(false);
    expect(categoryUpdateSchema.safeParse({}).success).toBe(false);
  });
});
