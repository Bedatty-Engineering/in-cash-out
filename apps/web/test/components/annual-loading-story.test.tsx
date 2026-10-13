import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';

import { LanguageProvider } from '../../src/components/language-provider.js';
import { LoadingOnly } from '../../src/stories/annual-dashboard.stories.js';

describe('annual dashboard loading story', () => {
  it('renders the dashboard request loading status without an API', () => {
    const markup = renderToStaticMarkup(<>{LoadingOnly.render?.(LoadingOnly.args!, {} as never)}</>);
    expect(markup).toContain('role="status"');
    expect(markup).toContain('aria-busy="true"');
    expect(markup).toContain('Loading your dashboard');
    expect(markup).toContain('data-testid="annual-story-state-marker"');
    expect(markup).toContain('Loading dashboard state');
    expect(markup).not.toContain('Enter a valid four-digit year');
  });
});
