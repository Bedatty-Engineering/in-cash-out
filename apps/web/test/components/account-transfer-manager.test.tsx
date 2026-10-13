import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';

import { AccountTransferManager } from '../../src/components/account-transfer-manager.js';
import { translate } from '../../src/lib/language.js';

describe('account transfer manager', () => {
  it('keeps the create action available without rendering an empty history panel', () => {
    const markup = renderToStaticMarkup(<AccountTransferManager householdId="10000000-0000-4000-8000-000000000001" accounts={[]} />);
    expect(markup).toContain('aria-label="New transfer"');
    expect(markup).not.toContain('Recent transfers');
    expect(markup).not.toContain('No transfers yet.');
    expect(markup).not.toContain('aria-hidden="true">+</span>');
    expect(markup).not.toContain('class="account-transfer-form resource-form"');
    expect(markup).not.toContain('name="amount"');
    expect(translate('Source account', 'pt-BR')).toBe('Conta de origem');
    expect(translate('Credit card bill payment', 'pt-BR')).toBe('Pagamento da fatura do cartão');
  });

  it('can move the transfer action into the account section toolbar', () => {
    const markup = renderToStaticMarkup(<AccountTransferManager householdId="10000000-0000-4000-8000-000000000001" accounts={[]} dialogOpen={false} onDialogOpenChange={() => undefined} showNewButton={false} />);

    expect(markup).not.toContain('Recent transfers');
    expect(markup).not.toContain('aria-label="New transfer"');
  });
});
