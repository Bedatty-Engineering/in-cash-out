import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';

import { VaultManager } from '../../src/components/vault-manager.js';
import { LanguageProvider } from '../../src/components/language-provider.js';
import { translate } from '../../src/lib/language.js';

describe('Vault manager', () => {
  it('explains the separate reserve ledger and account movement direction', () => {
    const markup = renderToStaticMarkup(<VaultManager householdId="10000000-0000-4000-8000-000000000001" />);

    expect(markup).toContain('Vault balance');
    expect(markup).toContain('class="vault-section-heading"');
    expect(markup).toContain('aria-label="About reserve balance"');
    expect(markup).toContain('role="tooltip"');
    expect(markup).not.toContain('vault-balance-note');
    expect(markup).toContain('does not calculate full account balances');
  });

  it('renders the reserve controls in Brazilian Portuguese', () => {
    const markup = renderToStaticMarkup(<LanguageProvider initialLanguage="pt-BR"><VaultManager householdId="10000000-0000-4000-8000-000000000001" /></LanguageProvider>);
    expect(markup).not.toContain('Vault balance');
    expect(markup).not.toContain('Add a movement');
    expect(markup).toContain(translate('Movement history', 'pt-BR'));
  });

  it('keeps movement entry closed until the add button is selected', () => {
    const markup = renderToStaticMarkup(<VaultManager householdId="10000000-0000-4000-8000-000000000001" />);

    expect(markup).toContain('Add a movement');
    expect(markup).toContain('aria-label="Add a movement"');
    expect(markup).toContain('class="button button-primary"');
    expect(markup).not.toContain('aria-hidden="true">+</span>');
    expect(markup).not.toContain('class="resource-list vault-history"');
    expect(markup).not.toContain('No Vault movements yet');
    expect(markup).not.toContain('Movement history</h2><p>');
    expect(markup).not.toContain('name="description"');
    expect(markup).not.toContain('name="amount"');
  });
});
