import { describe, expect, it } from 'vitest';

import { foodBudgetQuerySchema, foodBudgetSourceCreateSchema, foodBudgetSourceUpdateSchema, foodBudgetUpsertSchema } from '../src/food-budget.js';

const householdId = '10000000-0000-4000-8000-000000000001';

describe('Food budget contracts', () => {
  it('accepts a valid competence and positive safe-integer limit', () => {
    expect(foodBudgetUpsertSchema.parse({ householdId, competence: '2026-09', limitCents: 10_000 })).toMatchObject({ competence: '2026-09' });
  });

  it('rejects invalid months, unsafe limits, and unexpected fields', () => {
    expect(foodBudgetQuerySchema.safeParse({ householdId, competence: '2026-13' }).success).toBe(false);
    expect(foodBudgetUpsertSchema.safeParse({ householdId, competence: '2026-09', limitCents: 0 }).success).toBe(false);
    expect(foodBudgetUpsertSchema.safeParse({ householdId, competence: '2026-09', limitCents: Number.MAX_SAFE_INTEGER + 1 }).success).toBe(false);
    expect(foodBudgetQuerySchema.safeParse({ householdId, competence: '2026-09', limitCents: 1 }).success).toBe(false);
  });

  it('validates a named recurring food benefit source', () => {
    expect(foodBudgetSourceCreateSchema.parse({
      householdId, competence: '2026-09', name: 'VR Lucas', limitCents: 30_000,
    })).toMatchObject({ name: 'VR Lucas', competence: '2026-09', responsibleParty: 'shared' });
    expect(foodBudgetSourceCreateSchema.parse({
      householdId, competence: '2026-09', name: 'VR Amanda', limitCents: 20_000, responsibleParty: 'she',
    })).toMatchObject({ responsibleParty: 'she' });
    expect(foodBudgetSourceCreateSchema.safeParse({
      householdId, competence: '2026-09', name: ' ', limitCents: 30_000,
    }).success).toBe(false);
  });

  it('validates edits with a competence effective date', () => {
    expect(foodBudgetSourceUpdateSchema.parse({
      householdId, competence: '2026-10', name: 'VR Lucas', limitCents: 40_000, responsibleParty: 'he',
    })).toMatchObject({ competence: '2026-10', limitCents: 40_000, responsibleParty: 'he' });
    expect(foodBudgetSourceUpdateSchema.safeParse({
      householdId, competence: '2026-10', name: 'VR Lucas', limitCents: -1,
    }).success).toBe(false);
  });
});
