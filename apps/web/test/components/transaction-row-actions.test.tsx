import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';

import { TransactionRowActions } from '../../src/components/transaction-row-actions.js';

describe('TransactionRowActions', () => {
  it('keeps the primary action visible and groups secondary actions in More actions', () => {
    const markup = renderToStaticMarkup(<TransactionRowActions status="pending" onAction={() => undefined} />);

    expect(markup).toContain('button button-success');
    expect(markup).toContain('Settle');
    expect(markup).toContain('More actions');
    expect(markup).toContain('Cancel');
    expect(markup).toContain('Remove');
    expect(markup).not.toContain('class="text-button"');
  });

  it('shows confirm for planned transactions and keeps removal available when cancelled', () => {
    const planned = renderToStaticMarkup(<TransactionRowActions status="planned" onAction={() => undefined} />);
    const cancelled = renderToStaticMarkup(<TransactionRowActions status="cancelled" onAction={() => undefined} />);

    expect(planned).toContain('Confirm');
    expect(cancelled).toContain('Remove');
    expect(cancelled).not.toContain('>Cancel</button>');
  });

  it('styles the settle action as a positive success button', () => {
    const markup = renderToStaticMarkup(<TransactionRowActions status="pending" onAction={() => undefined} />);

    expect(markup).toContain('button button-success');
  });

  it('limits recurrence and installment actions to amount editing and settlement', () => {
    for (const source of ['recurrence', 'installment'] as const) {
      const markup = renderToStaticMarkup(<TransactionRowActions source={source} status="pending" onAction={() => undefined} />);

      expect(markup).toContain('Edit amount');
      expect(markup).toContain('Settle');
      expect(markup).not.toContain('>Cancel</button>');
      expect(markup).not.toContain('>Remove</button>');
    }
  });

  it('keeps removal available for transactions created directly in the dashboard', () => {
    const markup = renderToStaticMarkup(<TransactionRowActions source="manual" status="pending" onAction={() => undefined} />);

    expect(markup).toContain('>Cancel</button>');
    expect(markup).toContain('>Remove</button>');
    expect(markup).not.toContain('Edit amount');
  });

  it('does not expose generated-amount editing once a transaction is paid or cancelled', () => {
    const paid = renderToStaticMarkup(<TransactionRowActions source="recurrence" status="paid" onAction={() => undefined} />);
    const cancelled = renderToStaticMarkup(<TransactionRowActions source="installment" status="cancelled" onAction={() => undefined} />);

    expect(paid).not.toContain('Edit amount');
    expect(paid).not.toContain('Remove');
    expect(cancelled).not.toContain('Edit amount');
    expect(cancelled).not.toContain('Remove');
  });

  it('offers to undo payment for every paid transaction source', () => {
    for (const source of ['manual', 'recurrence', 'installment', 'income'] as const) {
      const markup = renderToStaticMarkup(<TransactionRowActions source={source} status="paid" onAction={() => undefined} />);
      expect(markup).toContain('Undo payment');
    }
  });
});
