import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';

import HouseholdPage from '../../src/app/(protected)/household/page.js';
import { LanguageProvider } from '../../src/components/language-provider.js';
import { translate } from '../../src/lib/language.js';

describe('household page', () => {
  it('shows one household area at a time under a clear section selector', () => {
    const markup = renderToStaticMarkup(
      <LanguageProvider initialLanguage="en"><HouseholdPage /></LanguageProvider>,
    );

    expect(markup).toContain('aria-label="Household sections"');
    expect(markup).toContain('aria-pressed="true"');
    expect(markup).toContain('aria-controls="household-accounts-panel"');
    expect(markup).toContain('Accounts');
    expect(markup).toContain('Income');
    expect(markup).toContain('Vault');
    expect(markup).toContain('Loans &amp; repayments');
    expect(markup).toContain('Investments');
    expect(markup).toContain('aria-controls="household-investments-panel"');
    expect(markup).toContain('id="household-accounts-panel"');
    expect(markup).toContain('id="household-income-panel" hidden=""');
    expect(markup).toContain('id="household-reserve-panel" hidden=""');
    expect(markup).toContain('id="household-loans-panel" hidden=""');
    expect(markup).toContain('id="household-investments-panel" hidden=""');
  });

  it('translates the grouped page into Brazilian Portuguese', () => {
    const markup = renderToStaticMarkup(
      <LanguageProvider initialLanguage="pt-BR"><HouseholdPage /></LanguageProvider>,
    );

    expect(markup).toContain(translate('Household finances', 'pt-BR'));
    expect(markup).toContain(translate('Manage accounts, income, reserve, loans, and investments in one place.', 'pt-BR'));
    expect(markup).toContain(`aria-label="${translate('Household sections', 'pt-BR')}"`);
  });
});
