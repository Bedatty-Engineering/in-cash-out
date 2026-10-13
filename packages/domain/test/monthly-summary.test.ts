import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';
import { z } from 'zod';

import {
  calculateRealizedMonthlySummary,
  type RealizedTransaction,
} from '../src/monthly-summary.js';

const amountCentsSchema = z.number().int().safe().positive();
const competenceSchema = z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/);
const paidFixtureTransactionSchema = z.object({
  type: z.enum(['income', 'expense']),
  amountCents: amountCentsSchema,
  status: z.literal('paid'),
  competence: competenceSchema,
  settledAt: z.string().datetime(),
});
const cancelledFixtureTransactionSchema = z.object({
  type: z.enum(['income', 'expense']),
  amountCents: amountCentsSchema,
  status: z.literal('cancelled'),
  competence: competenceSchema,
});
const fixtureFileSchema = z.object({
  cases: z.array(
    z.object({
      name: z.string().min(1),
      competence: competenceSchema,
      transactions: z.array(
        z.discriminatedUnion('status', [
          paidFixtureTransactionSchema,
          cancelledFixtureTransactionSchema,
        ]),
      ),
      expected: z.object({
        totalIncomeCents: z.number().int().safe().nonnegative(),
        totalExpenseCents: z.number().int().safe().nonnegative(),
        resultCents: z.number().int().safe(),
      }),
    }),
  ),
});

const fixturePath = fileURLToPath(
  new URL('./fixtures/monthly-summary.json', import.meta.url),
);
const fixtureInput: unknown = JSON.parse(readFileSync(fixturePath, 'utf8'));
const fixture = fixtureFileSchema.parse(fixtureInput);

describe('calculateRealizedMonthlySummary', () => {
  for (const fixtureCase of fixture.cases) {
    it(fixtureCase.name, () => {
      expect(
        calculateRealizedMonthlySummary(
          fixtureCase.competence,
          fixtureCase.transactions,
        ),
      ).toEqual(fixtureCase.expected);
    });
  }

  it('has reference scenarios with positive and negative results', () => {
    const results = fixture.cases.map(
      (fixtureCase) => fixtureCase.expected.resultCents,
    );

    expect(results.some((result) => result > 0)).toBe(true);
    expect(results.some((result) => result < 0)).toBe(true);
  });

  it('includes only transactions from the requested competence', () => {
    const transactions: readonly RealizedTransaction[] = [
      {
        type: 'income',
        amountCents: 10000,
        status: 'paid',
        competence: '2026-03',
        settledAt: '2026-03-01T12:00:00.000Z',
      },
      {
        type: 'income',
        amountCents: 90000,
        status: 'paid',
        competence: '2026-04',
        settledAt: '2026-04-01T12:00:00.000Z',
      },
    ];

    expect(calculateRealizedMonthlySummary('2026-03', transactions)).toEqual({
      totalIncomeCents: 10000,
      totalExpenseCents: 0,
      resultCents: 10000,
    });
  });

  it('rejects a paid transaction without a settlement date at runtime', () => {
    const invalidTransactions: unknown = [
      {
        type: 'income',
        amountCents: 10000,
        status: 'paid',
        competence: '2026-03',
      },
    ];

    expect(() =>
      calculateRealizedMonthlySummary(
        '2026-03',
        invalidTransactions as readonly RealizedTransaction[],
      ),
    ).toThrow('settlement date');
  });

  it.each([0, -1, 10.5, Number.MAX_SAFE_INTEGER + 1])(
    'rejects a domain amount that is not a positive safe integer: %s',
    (amountCents) => {
      const invalidTransactions: unknown = [
        {
          type: 'expense',
          amountCents,
          status: 'paid',
          competence: '2026-03',
          settledAt: '2026-03-01T12:00:00.000Z',
        },
      ];

      expect(() =>
        calculateRealizedMonthlySummary(
          '2026-03',
          invalidTransactions as readonly RealizedTransaction[],
        ),
      ).toThrow('safe positive integer');
    },
  );

  it('rejects intermediate overflow when aggregating cents', () => {
    const transactions: readonly RealizedTransaction[] = [
      {
        type: 'income',
        amountCents: Number.MAX_SAFE_INTEGER,
        status: 'paid',
        competence: '2026-03',
        settledAt: '2026-03-01T12:00:00.000Z',
      },
      {
        type: 'income',
        amountCents: 1,
        status: 'paid',
        competence: '2026-03',
        settledAt: '2026-03-02T12:00:00.000Z',
      },
    ];

    expect(() =>
      calculateRealizedMonthlySummary('2026-03', transactions),
    ).toThrow('overflow');
  });

  it('accepts optional settlement in cancelled without including it', () => {
    const transactions = [
      {
        type: 'income',
        amountCents: 10000,
        status: 'cancelled',
        competence: '2026-03',
        settledAt: '2026-03-01T12:00:00.000Z',
      },
    ] as const satisfies readonly RealizedTransaction[];

    expect(calculateRealizedMonthlySummary('2026-03', transactions)).toEqual({
      totalIncomeCents: 0,
      totalExpenseCents: 0,
      resultCents: 0,
    });
  });
});
