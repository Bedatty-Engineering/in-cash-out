import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';

import { parsePositiveCents, TransactionForm } from '../../src/components/transaction-form.js';

describe('TransactionForm', () => {
  it('renders the main transaction fields with English labels', () => {
    const markup = renderToStaticMarkup(<TransactionForm accounts={[]} categories={[]} competence="2026-01" householdId="10000000-0000-4000-8000-000000000001" onSaved={() => undefined} />);
    expect(markup).toContain('Description');
    expect(markup).toContain('Amount (BRL)');
    expect(markup).toContain('Accounting period');
    expect(markup).toContain('Responsible party');
    expect(markup).toContain('Payment method');
    expect(markup).toContain('Pix outflow (excluded from ordinary totals)');
    expect(markup).toContain('Save transaction');
    expect(markup).not.toContain('access_token');
  });

  it.each([
    ['12', 1200],
    ['12.3', 1230],
    ['12.34', 1234],
  ])('converts %s to exact integer cents', (input, expected) => {
    expect(parsePositiveCents(input)).toBe(expected);
  });

  it.each(['0', '-1', '1.234', '1,23', '90071992547409.92', ''])('rejects invalid positive amounts: %s', (input) => {
    expect(parsePositiveCents(input)).toBeUndefined();
  });
});
