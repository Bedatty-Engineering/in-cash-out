import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';

import { formatBrlInput, MoneyInput, parseBrlAmountCents } from '../../src/components/money-input.js';

describe('BRL amount inputs', () => {
  it('formats amounts and accepts Brazilian, plain, and signed decimal input', () => {
    expect(formatBrlInput(162_100)).toBe('R$\u00a01.621,00');
    expect(parseBrlAmountCents('R$ 1.621,00')).toBe(162_100);
    expect(parseBrlAmountCents('1621')).toBe(162_100);
    expect(parseBrlAmountCents('1,62')).toBe(162);
    expect(parseBrlAmountCents('-1,62', true)).toBe(-162);
    expect(parseBrlAmountCents('1,234')).toBeUndefined();
  });

  it('renders a formatted BRL value and a canonical decimal form value', () => {
    const markup = renderToStaticMarkup(<form><label>Amount<MoneyInput name="amount" defaultAmountCents={162_100} required /></label></form>);
    expect(markup).toContain('value="R$ 1.621,00"');
    expect(markup).toContain('type="hidden" name="amount" value="1621.00"');
  });
});
