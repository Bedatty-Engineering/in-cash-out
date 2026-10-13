import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';

import { TransactionWorkspaceNav } from '../../src/components/app-shell.js';
import { LanguageProvider } from '../../src/components/language-provider.js';

describe('transaction workspace navigation', () => {
  it('marks the current transaction workspace section in the segmented menu', () => {
    const markup = renderToStaticMarkup(
      <LanguageProvider initialLanguage="pt-BR"><TransactionWorkspaceNav pathname="/recurrences" /></LanguageProvider>,
    );

    expect(markup).toContain('aria-label="Recursos de transações"');
    expect(markup).toContain('<a aria-current="page" href="/recurrences">Recorrências</a>');
    expect(markup).toContain('href="/transactions">Transações</a>');
    expect(markup).toContain('href="/installments">Parcelamentos</a>');
    expect(markup).not.toContain('href="/food">Alimentação</a>');
  });

  it('marks the transaction ledger as active on its page', () => {
    const markup = renderToStaticMarkup(
      <LanguageProvider initialLanguage="pt-BR"><TransactionWorkspaceNav pathname="/transactions" /></LanguageProvider>,
    );

    expect(markup).toContain('<a aria-current="page" href="/transactions">Transações</a>');
  });
});
