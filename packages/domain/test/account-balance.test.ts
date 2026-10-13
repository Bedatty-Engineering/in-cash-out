import { describe, expect, it } from 'vitest';

import { calculateAccountBalance } from '../src/account-balance.js';

describe('verified account balance', () => {
  const opening = { asOfDate: '2026-07-31', balanceCents: 1_000 };

  it('excludes opening-day postings, nets signed same-day reversals, and includes the competence end', () => {
    expect(calculateAccountBalance(opening, [
      { effectiveDate: '2026-07-31', amountCents: 500 },
      { effectiveDate: '2026-08-31', amountCents: -300 },
      { effectiveDate: '2026-08-15', amountCents: 400 },
      { effectiveDate: '2026-08-31', amountCents: 300 },
      { effectiveDate: '2026-09-01', amountCents: 900 },
    ], '2026-08')).toBe(1_400);
  });

  it('carries a verified negative asset balance into a later competence', () => {
    expect(calculateAccountBalance({ asOfDate: '2026-01-01', balanceCents: -100 }, [], '2026-08')).toBe(-100);
  });

  it('does not report a balance before the opening is effective', () => {
    expect(calculateAccountBalance({ asOfDate: '2026-09-01', balanceCents: 100 }, [], '2026-08')).toBeNull();
  });

  it('counts transfers even when they predate the opening snapshot', () => {
    expect(calculateAccountBalance({ asOfDate: '2026-08-10', balanceCents: 1_000 }, [
      { effectiveDate: '2026-08-05', amountCents: -250, includeBeforeOpening: true },
      { effectiveDate: '2026-08-05', amountCents: 250 },
    ], '2026-08')).toBe(750);
  });

  it('rejects unsafe end-of-day cent overflow while allowing same-day offsetting postings', () => {
    expect(calculateAccountBalance({ asOfDate: '2026-07-31', balanceCents: Number.MAX_SAFE_INTEGER }, [
      { effectiveDate: '2026-08-01', amountCents: 2 },
      { effectiveDate: '2026-08-01', amountCents: -2 },
    ], '2026-08')).toBe(Number.MAX_SAFE_INTEGER);
    expect(() => calculateAccountBalance({ asOfDate: '2026-07-31', balanceCents: Number.MAX_SAFE_INTEGER }, [
      { effectiveDate: '2026-08-01', amountCents: 1 },
    ], '2026-08')).toThrow(RangeError);
  });
});
