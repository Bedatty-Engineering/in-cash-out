import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';

import { ActionMenu } from '../../src/components/action-menu.js';
import { LanguageProvider } from '../../src/components/language-provider.js';
import { translate } from '../../src/lib/language.js';

describe('ActionMenu', () => {
  it('keeps secondary actions collapsed behind a consistent disclosure', () => {
    const markup = renderToStaticMarkup(<ActionMenu><button type="button">Audit</button><button type="button">Remove</button></ActionMenu>);

    expect(markup).toContain('<details class="action-menu">');
    expect(markup).toContain('<summary class="button button-secondary action-menu-trigger">More actions<span aria-hidden="true">⌄</span></summary>');
    expect(markup).not.toContain('<details class="action-menu" open');
    expect(markup).toContain('<button type="button">Audit</button>');
  });

  it('localizes the disclosure label', () => {
    const markup = renderToStaticMarkup(<LanguageProvider initialLanguage="pt-BR"><ActionMenu><button type="button">Auditoria</button></ActionMenu></LanguageProvider>);

    expect(markup).toContain(`>${translate('More actions', 'pt-BR')}<span aria-hidden="true">⌄</span></summary>`);
  });
});
