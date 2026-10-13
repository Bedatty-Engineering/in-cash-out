import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';

import {
  calculateDashboardMonthly,
  type DashboardMonthlyInput,
} from '../src/dashboard-monthly.js';

const fixture = JSON.parse(readFileSync(fileURLToPath(
  new URL('./fixtures/dashboard-monthly.json', import.meta.url),
), 'utf8')) as DashboardMonthlyInput & { expected: ReturnType<typeof calculateDashboardMonthly> };

describe('calculateDashboardMonthly', () => {
  it('calculates sample monthly flows and closing balances without duplicating Food', () => {
    const result = calculateDashboardMonthly(fixture);
    expect(result).toMatchObject(fixture.expected);
    expect(result.nonFoodExpenseCents).toBe(5000);
    expect(result.forecast).toEqual({
      planned: { totalIncomeCents: 0, totalExpenseCents: 0 },
      pending: { totalIncomeCents: 0, totalExpenseCents: 3000 },
      remaining: { totalIncomeCents: 0, totalExpenseCents: 3000 },
      projected: { totalIncomeCents: 10000, totalExpenseCents: 15000, resultCents: -5000 },
    });
  });

  it('carries patrimonial and receivable balances into an empty competence', () => {
    expect(calculateDashboardMonthly({ ...fixture, competence: '2026-11' })).toEqual({
      totalIncomeCents: 0,
      totalExpenseCents: 0,
      resultCents: 0,
      foodExpenseCents: 0,
      nonFoodExpenseCents: 0,
      vaultBalanceCents: 26000,
      pixOutflowCents: 0,
      loanOutstandingPrincipalCents: 15000,
      investmentBalanceCents: 10750,
      forecast: {
        planned: { totalIncomeCents: 0, totalExpenseCents: 0 },
        pending: { totalIncomeCents: 0, totalExpenseCents: 0 },
        remaining: { totalIncomeCents: 0, totalExpenseCents: 0 },
        projected: { totalIncomeCents: 0, totalExpenseCents: 0, resultCents: 0 },
      },
    });
  });

  it('sums investment movements without requiring an opening balance', () => {
    expect(calculateDashboardMonthly(fixture).investmentBalanceCents).toBe(3750);
    expect(calculateDashboardMonthly({ ...fixture, competence: '2026-07' }).investmentBalanceCents).toBe(0);
  });

  it('nets same-day investment movements before validating closing balance', () => {
    const result = calculateDashboardMonthly({
      ...fixture,
      investmentOpening: { asOfDate: '2026-08-31', balanceCents: 0 },
      investmentMovements: [
        { kind: 'withdrawal', amountCents: 200, movementDate: '2026-09-01', status: 'completed' },
        { kind: 'contribution', amountCents: 200, movementDate: '2026-09-01', status: 'completed' },
      ],
    });
    expect(result.investmentBalanceCents).toBe(0);
  });

  it('rejects a negative intermediate daily investment balance even if a later day recovers', () => {
    expect(() => calculateDashboardMonthly({
      ...fixture,
      investmentOpening: { asOfDate: '2026-08-31', balanceCents: 100 },
      investmentMovements: [
        { kind: 'withdrawal', amountCents: 101, movementDate: '2026-09-01', status: 'completed' },
        { kind: 'contribution', amountCents: 101, movementDate: '2026-09-02', status: 'completed' },
      ],
    })).toThrow(/negative/i);
  });

  it('rejects reversed contributions that expose a negative later closing balance', () => {
    expect(() => calculateDashboardMonthly({
      ...fixture,
      investmentOpening: { asOfDate: '2026-08-31', balanceCents: 0 },
      investmentMovements: [
        { kind: 'contribution', amountCents: 100, movementDate: '2026-09-01', status: 'reversed' },
        { kind: 'withdrawal', amountCents: 100, movementDate: '2026-09-02', status: 'completed' },
      ],
    })).toThrow(/negative/i);
  });

  it('ignores legacy opening snapshots and rejects unsafe movement-only sums', () => {
    expect(calculateDashboardMonthly({
      ...fixture, competence: '2026-08', investmentMovements: [
        { kind: 'contribution', amountCents: 1, movementDate: '2026-08-31', status: 'completed' },
      ],
    }).investmentBalanceCents).toBe(1);
    expect(() => calculateDashboardMonthly({
      ...fixture,
      investmentMovements: [
        { kind: 'contribution', amountCents: Number.MAX_SAFE_INTEGER, movementDate: '2026-09-01', status: 'completed' },
        { kind: 'contribution', amountCents: 1, movementDate: '2026-09-02', status: 'completed' },
      ],
    })).toThrow(/overflow/i);
  });

  it('keeps loan principal separate from Pix outflows', () => {
    const advances = [
      {
        principalCents: 5000,
        advanceDate: '2026-09-30',
        status: 'overdue',
        repayments: [
          { amountCents: 1000, paidAt: '2026-09-30', status: 'paid' },
          { amountCents: 500, paidAt: '2026-09-30', status: 'reversed' },
        ],
      },
      {
        principalCents: 3000,
        advanceDate: '2026-08-31',
        status: 'overdue',
        repayments: [],
      },
    ] as const;

    const september = calculateDashboardMonthly({
      ...fixture,
      fundPixAdvances: advances,
    });
    expect(september.pixOutflowCents).toBe(9000);
    expect(september.loanOutstandingPrincipalCents).toBe(7000);

    const october = calculateDashboardMonthly({
      ...fixture,
      competence: '2026-10',
      fundPixAdvances: advances,
    });
    expect(october.pixOutflowCents).toBe(0);
    expect(october.loanOutstandingPrincipalCents).toBe(7000);
  });

  it('counts paid Pix expenses and Pix transfers without changing ordinary totals', () => {
    const result = calculateDashboardMonthly({
      ...fixture,
      transactions: [
        ...fixture.transactions,
        { type: 'expense', amountCents: 3000, competence: '2026-09', status: 'pending', paymentMethod: 'pix' },
      ],
    });
    expect(result.pixOutflowCents).toBe(9000);
    expect(result.totalExpenseCents).toBe(12000);
    expect(result.resultCents).toBe(-2000);
    expect(result.forecast.pending.totalExpenseCents).toBe(6000);
  });

  it('separates planned and persisted pending ordinary transactions by competence', () => {
    const result = calculateDashboardMonthly({
      ...fixture,
      transactions: [
        ...fixture.transactions,
        { type: 'income', amountCents: 5000, competence: '2026-09', status: 'planned' },
        { type: 'expense', amountCents: 2000, competence: '2026-09', status: 'planned', categoryName: 'Food', paymentMethod: 'pix' },
        { type: 'income', amountCents: 4000, competence: '2026-09', status: 'pending' },
        { type: 'expense', amountCents: 1000, competence: '2026-09', status: 'cancelled' },
        { type: 'income', amountCents: 999, competence: '2026-10', status: 'pending' },
        { type: 'transfer', amountCents: 700, competence: '2026-09', status: 'planned' },
        { type: 'contribution', amountCents: 600, competence: '2026-09', status: 'pending' },
        { type: 'withdrawal', amountCents: 500, competence: '2026-09', status: 'planned' },
      ],
    });
    expect(result.forecast).toEqual({
      planned: { totalIncomeCents: 5000, totalExpenseCents: 2000 },
      pending: { totalIncomeCents: 4000, totalExpenseCents: 3000 },
      remaining: { totalIncomeCents: 9000, totalExpenseCents: 5000 },
      projected: { totalIncomeCents: 19000, totalExpenseCents: 17000, resultCents: 2000 },
    });
    expect(result.totalIncomeCents).toBe(10000);
    expect(result.totalExpenseCents).toBe(12000);
    expect(result.foodExpenseCents).toBe(7000);
    expect(result.pixOutflowCents).toBe(9000);
    expect(result.vaultBalanceCents).toBe(17000);
    expect(result.loanOutstandingPrincipalCents).toBe(15000);
    expect(result.investmentBalanceCents).toBe(3750);
  });

  it('rejects forecast bucket and projected overflows', () => {
    const transaction = (amountCents: number, status: 'planned' | 'pending') => ({
      type: 'income' as const, amountCents, competence: '2026-09', status,
    });
    expect(() => calculateDashboardMonthly({
      ...fixture, transactions: [transaction(Number.MAX_SAFE_INTEGER, 'planned'), transaction(1, 'planned')],
    })).toThrow(RangeError);
    expect(() => calculateDashboardMonthly({
      ...fixture, transactions: [transaction(Number.MAX_SAFE_INTEGER, 'planned'), transaction(1, 'pending')],
    })).toThrow(RangeError);
    expect(() => calculateDashboardMonthly({
      ...fixture, transactions: [
        { type: 'income', amountCents: 1, competence: '2026-09', status: 'paid', settledAt: '2026-09-01T12:00:00.000Z' },
        transaction(Number.MAX_SAFE_INTEGER, 'planned'),
      ],
    })).toThrow(RangeError);
  });

  it('rejects invalid dates, unsafe cents, overpayment, and overflow', () => {
    expect(() => calculateDashboardMonthly({ ...fixture, competence: '2026-13' })).toThrow(RangeError);
    expect(() => calculateDashboardMonthly({ ...fixture, vaultMovements: [
      { direction: 'contribution', amountCents: 1, movementDate: '2026-02-30', status: 'completed' },
    ] })).toThrow(RangeError);
    expect(() => calculateDashboardMonthly({ ...fixture, transactions: [{
      type: 'income', amountCents: 1, competence: '2026-09', status: 'paid',
      settledAt: '2026-02-30T12:00:00.000Z',
    }] })).toThrow(RangeError);
    expect(() => calculateDashboardMonthly({ ...fixture, fundPixAdvances: [{
      principalCents: 100, advanceDate: '2026-09-01', status: 'repaid',
      repayments: [{ amountCents: 101, paidAt: '2026-09-02', status: 'paid' }],
    }] })).toThrow(RangeError);
    expect(() => calculateDashboardMonthly({ ...fixture, vaultMovements: [
      { direction: 'contribution', amountCents: Number.MAX_SAFE_INTEGER, movementDate: '2026-08-31', status: 'completed' },
      { direction: 'contribution', amountCents: 1, movementDate: '2026-09-01', status: 'completed' },
    ] })).toThrow(RangeError);
  });
});
