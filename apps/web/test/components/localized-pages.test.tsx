import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';

import { LanguageProvider } from '../../src/components/language-provider.js';
import { LoginPageContent } from '../../src/components/login-page-content.js';
import { RecurrenceManager } from '../../src/components/recurrence-manager.js';

describe('localized page surfaces', () => {
  it('keeps recurrence creation collapsed behind a right-side add action', () => {
    const markup = renderToStaticMarkup(<LanguageProvider initialLanguage="pt-BR"><RecurrenceManager /></LanguageProvider>);

    expect(markup).toContain('Adicionar recorrência');
    expect(markup).not.toContain('Nova transação recorrente');
    expect(markup).toContain('account-total');
    expect(markup).toContain('account-list-heading');
    expect(markup).toContain('account-card recurrence-list-card');
  });

  it('renders recurrence controls without English fallback in Brazilian Portuguese', () => {
    const markup = renderToStaticMarkup(<LanguageProvider initialLanguage="pt-BR"><RecurrenceManager /></LanguageProvider>);
    expect(markup).not.toContain('New recurring transaction');
    expect(markup).not.toContain('Recurrence rules');
    expect(markup).not.toContain('Create recurrence');
  });

  it('renders login content and form without English fallback in Brazilian Portuguese', () => {
    const markup = renderToStaticMarkup(<LoginPageContent initialLanguage="pt-BR" nextPath="/" />);
    expect(markup).not.toContain('Sign in to your space');
    expect(markup).not.toContain('Email address');
    expect(markup).not.toContain('Password');
  });
});
