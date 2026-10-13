import { describe, expect, it } from 'vitest';

import { calculateFoodBudget } from '../src/food-budget.js';

describe('calculateFoodBudget', () => {
  it('counts only paid Food expenses in the selected accounting competence', () => {
    const result = calculateFoodBudget('2026-09', 10_000, [
      { type: 'expense', categoryName: 'Food', competence: '2026-09', status: 'paid', amountCents: 5_000 },
      { type: 'expense', categoryName: 'Food', competence: '2026-09', status: 'pending', amountCents: 3_000 },
      { type: 'expense', categoryName: 'Food', competence: '2026-09', status: 'cancelled', amountCents: 2_000 },
      { type: 'expense', categoryName: 'Housing', competence: '2026-09', status: 'paid', amountCents: 4_000 },
      { type: 'expense', categoryName: 'Food', competence: '2026-10', status: 'paid', amountCents: 7_000 },
    ]);

    expect(result).toEqual({
      limitCents: 10_000,
      consumedCents: 5_000,
      availableCents: 5_000,
      consumptionPercent: 50,
      reachedThresholds: [],
    });
  });

  it('reports 80 percent and 100 percent thresholds without rounding cents', () => {
    expect(calculateFoodBudget('2026-09', 10_000, [
      { type: 'expense', categoryName: 'Food', competence: '2026-09', status: 'paid', amountCents: 8_000 },
    ]).reachedThresholds).toEqual([80]);
    expect(calculateFoodBudget('2026-09', 10_000, [
      { type: 'expense', categoryName: 'Food', competence: '2026-09', status: 'paid', amountCents: 10_000 },
    ]).reachedThresholds).toEqual([80, 100]);
  });

  it('allows spending above the limit and returns a negative available balance', () => {
    const result = calculateFoodBudget('2026-09', 10_000, [
      { type: 'expense', categoryName: 'Food', competence: '2026-09', status: 'paid', amountCents: 12_500 },
    ]);

    expect(result.availableCents).toBe(-2_500);
    expect(result.consumptionPercent).toBe(125);
    expect(result.reachedThresholds).toEqual([80, 100]);
  });

  it('rejects an invalid limit or competence', () => {
    expect(() => calculateFoodBudget('2026-09', 0, [])).toThrow();
    expect(() => calculateFoodBudget('2026-13', 10_000, [])).toThrow();
  });
});
