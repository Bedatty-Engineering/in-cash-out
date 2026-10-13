import { describe, expect, expectTypeOf, it } from 'vitest';

import { transactionSchema } from '../src/transaction.js';
import { transactionCreateSchema, transactionListQuerySchema, transactionUpdateSchema } from '../src/transaction.js';

const validPaidTransaction = {
  type: 'income',
  amountCents: 12500,
  status: 'paid',
  competence: '2026-01',
  settledAt: '2026-01-05T12:00:00.000Z',
} as const;

function brazilToday(): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo' }).format(new Date());
}

function nextDate(date: string): string {
  const next = new Date(`${date}T00:00:00.000Z`);
  next.setUTCDate(next.getUTCDate() + 1);
  return next.toISOString().slice(0, 10);
}

const transactionTypes = [
  'income',
  'expense',
  'transfer',
  'contribution',
  'withdrawal',
] as const;
const transactionStatuses = [
  'planned',
  'pending',
  'paid',
  'cancelled',
] as const;

describe('transactionSchema', () => {
  it('accepts a valid realized transaction', () => {
    expect(transactionSchema.parse(validPaidTransaction)).toEqual(
      validPaidTransaction,
    );
  });

  it('infers a required settlement date after discriminating paid', () => {
    const transaction = transactionSchema.parse(validPaidTransaction);

    if (transaction.status === 'paid') {
      expectTypeOf(transaction.settledAt).toEqualTypeOf<string>();
    }
  });

  it.each(transactionTypes)('accepts the allowed type: %s', (type) => {
    expect(
      transactionSchema.parse({ ...validPaidTransaction, type }).type,
    ).toBe(type);
  });

  it.each(transactionStatuses)('accepts the allowed status: %s', (status) => {
    const input = {
      ...validPaidTransaction,
      status,
      ...(status === 'paid'
        ? { settledAt: validPaidTransaction.settledAt }
        : { settledAt: undefined }),
    };

    expect(transactionSchema.parse(input).status).toBe(status);
  });

  it.each(['unknown', '', null, undefined])(
    'rejects a disallowed type: %s',
    (type) => {
      expect(() =>
        transactionSchema.parse({ ...validPaidTransaction, type }),
      ).toThrow();
    },
  );

  it.each(['unknown', '', null, undefined])(
    'rejects a disallowed status: %s',
    (status) => {
      expect(() =>
        transactionSchema.parse({ ...validPaidTransaction, status }),
      ).toThrow();
    },
  );

  it.each([0, -1, 10.5, Number.MAX_SAFE_INTEGER + 1])(
    'rejects an invalid cent amount: %s',
    (amountCents) => {
      expect(() =>
        transactionSchema.parse({ ...validPaidTransaction, amountCents }),
      ).toThrow();
    },
  );

  it.each(['2026-1', '2026-13', '26-01'])('rejects an invalid competence: %s', (competence) => {
    expect(() =>
      transactionSchema.parse({ ...validPaidTransaction, competence }),
    ).toThrow();
  });

  it('rejects a paid transaction without a settlement date', () => {
    const { settledAt: _settledAt, ...withoutSettlement } = validPaidTransaction;

    expect(() => transactionSchema.parse(withoutSettlement)).toThrow();
  });

  it('rejects a future Brazil-local settlement date for a paid transaction', () => {
    expect(transactionSchema.safeParse({
      ...validPaidTransaction,
      settledAt: `${nextDate(brazilToday())}T12:00:00.000Z`,
    }).success).toBe(false);
  });

  it('accepts a cancelled transaction without a settlement date', () => {
    expect(
      transactionSchema.parse({
        type: 'expense',
        amountCents: 5000,
        status: 'cancelled',
        competence: '2026-01',
      }),
    ).toEqual({
      type: 'expense',
      amountCents: 5000,
      status: 'cancelled',
      competence: '2026-01',
    });
  });

  it('accepts and preserves a settlement date in an unpaid status', () => {
    const transaction = transactionSchema.parse({
      type: 'expense',
      amountCents: 5000,
      status: 'cancelled',
      competence: '2026-01',
      settledAt: '2026-01-05T12:00:00.000Z',
    });

    expect(transaction.settledAt).toBe('2026-01-05T12:00:00.000Z');
  });
});

describe('transaction API contracts', () => {
  const ordinaryExpense = {
    householdId: '10000000-0000-4000-8000-000000000001',
    description: 'Sample ordinary expense',
    type: 'expense',
    amountCents: 2500,
    competence: '2026-01',
    dueDate: '2026-01-31',
    responsibleParty: 'shared',
    accountId: null,
    categoryId: null,
    status: 'pending',
  } as const;

  it('accepts ordinary transaction records and requires settlement for paid status', () => {
    expect(transactionCreateSchema.parse(ordinaryExpense)).toMatchObject({ description: ordinaryExpense.description });
    expect(transactionCreateSchema.safeParse({ ...ordinaryExpense, status: 'paid' }).success).toBe(false);
    expect(transactionCreateSchema.safeParse({ ...ordinaryExpense, status: 'paid', settledAt: '2026-01-31T12:00:00.000Z' }).success).toBe(false);
    expect(transactionCreateSchema.safeParse({ ...ordinaryExpense, accountId: '30000000-0000-4000-8000-000000000001', status: 'paid', settledAt: '2026-01-31T12:00:00.000Z' }).success).toBe(true);
    expect(transactionCreateSchema.safeParse({ ...ordinaryExpense, type: 'transfer', paymentMethod: 'pix', status: 'paid', settledAt: '2026-01-31T12:00:00.000Z' }).success).toBe(true);
  });

  it('rejects future settlement dates for paid transactions and paid updates', () => {
    const futureSettledAt = `${nextDate(brazilToday())}T12:00:00.000Z`;
    const paidTransaction = {
      ...ordinaryExpense,
      accountId: '30000000-0000-4000-8000-000000000001',
      status: 'paid',
      settledAt: futureSettledAt,
    };

    expect(transactionCreateSchema.safeParse(paidTransaction).success).toBe(false);
    expect(transactionUpdateSchema.safeParse({ status: 'paid', settledAt: futureSettledAt }).success).toBe(false);
    expect(transactionUpdateSchema.safeParse({ status: 'paid', settledAt: `${brazilToday()}T12:00:00.000Z` }).success).toBe(true);
  });

  it('requires the Pix method for a non-ordinary Pix outflow', () => {
    expect(transactionCreateSchema.safeParse({ ...ordinaryExpense, type: 'transfer' }).success).toBe(false);
    expect(transactionCreateSchema.safeParse({ ...ordinaryExpense, type: 'transfer', paymentMethod: 'pix' }).success).toBe(true);
    expect(transactionCreateSchema.safeParse({ ...ordinaryExpense, type: 'transfer', paymentMethod: 'credit_card' }).success).toBe(false);
    expect(transactionCreateSchema.safeParse({ ...ordinaryExpense, type: 'contribution' }).success).toBe(false);
    expect(transactionCreateSchema.safeParse({ ...ordinaryExpense, type: 'withdrawal' }).success).toBe(false);
  });

  it('bounds pagination and requires at least one patch field', () => {
    expect(transactionListQuerySchema.safeParse({ householdId: ordinaryExpense.householdId, limit: 101 }).success).toBe(false);
    expect(transactionUpdateSchema.safeParse({}).success).toBe(false);
    expect(transactionUpdateSchema.safeParse({ status: 'cancelled' }).success).toBe(true);
  });

  it('allows carried sources in history filters but not new or edited transactions', () => {
    expect(transactionListQuerySchema.safeParse({ householdId: ordinaryExpense.householdId,
      status: 'carried_over' }).success).toBe(true);
    expect(transactionCreateSchema.safeParse({ ...ordinaryExpense, status: 'carried_over' }).success).toBe(false);
    expect(transactionUpdateSchema.safeParse({ status: 'carried_over' }).success).toBe(false);
  });

  it('rejects calendar-invalid due dates', () => {
    expect(transactionCreateSchema.safeParse({ ...ordinaryExpense, dueDate: '2026-02-30' }).success).toBe(false);
  });
});
