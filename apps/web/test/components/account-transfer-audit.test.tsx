import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';

import { AccountTransferAudit } from '../../src/components/account-transfer-audit.js';
import { LanguageProvider } from '../../src/components/language-provider.js';

describe('account transfer audit', () => {
  it('starts collapsed and uses the same expandable audit trail control as other finance entries', () => {
    const markup = renderToStaticMarkup(
      <LanguageProvider initialLanguage="pt-BR">
        <AccountTransferAudit householdId="10000000-0000-4000-8000-000000000001" transferId="20000000-0000-4000-8000-000000000001" />
      </LanguageProvider>,
    );

    expect(markup).toContain('<details class="installment-audit account-transfer-audit">');
    expect(markup).toContain('<summary>Trilha de auditoria</summary>');
    expect(markup).not.toContain('open=""');
  });
});
