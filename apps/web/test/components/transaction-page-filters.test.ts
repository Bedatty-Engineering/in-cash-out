import { describe, expect, it } from 'vitest';

import { readTransactionUrlFilters, transactionPageResult, transactionQuery } from '../../src/app/(protected)/transactions/page.js';

describe('transaction drilldown URL', () => {
  it('reads a valid competence, paid status, and all supported dimensions', () => {
    expect(readTransactionUrlFilters('?competence=2026-01&status=paid&paymentMethod=pix&responsibleParty=he&accountId=10000000-0000-4000-8000-000000000001&categoryId=10000000-0000-4000-8000-000000000002')).toEqual({
      competence: '2026-01', status: 'paid', paymentMethod: 'pix', responsibleParty: 'he', accountId: '10000000-0000-4000-8000-000000000001', categoryId: '10000000-0000-4000-8000-000000000002',
    });
  });
});

describe('transaction paging', () => {
  it('requests a lookahead row and advances the offset by 50', () => {
    expect(transactionQuery({ householdId: 'household', competence: '2026-01', status: 'paid', paymentMethod: '', responsibleParty: 'he', accountId: '', categoryId: '' }, 2).toString()).toBe('householdId=household&competence=2026-01&status=paid&responsibleParty=he&limit=51&offset=100');
  });

  it('shows only 50 rows and detects the next page from the lookahead', () => {
    const page = transactionPageResult(Array.from({ length: 51 }, (_, index) => ({ id: index })), 1);
    expect(page.rows).toHaveLength(50);
    expect(page.hasNext).toBe(true);
    expect(page.start).toBe(51);
    expect(page.end).toBe(100);
  });
});
