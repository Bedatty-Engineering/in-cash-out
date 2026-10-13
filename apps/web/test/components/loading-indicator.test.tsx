import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';

import { LoadingIndicator } from '../../src/components/loading-indicator.js';

describe('loading indicator', () => {
  it('uses the supplied local brand asset and exposes an accessible status', () => {
    const markup = renderToStaticMarkup(<LoadingIndicator label="Loading transactions…" size="section" />);
    expect(markup).toContain('role="status"');
    expect(markup).toContain('aria-busy="true"');
    expect(markup).toContain('Loading transactions…');
    expect(markup).toContain('/in-cash-out-loading-256.png');
  });

  it('uses the largest local asset for the initial screen and has compact inline sizing', () => {
    const screenMarkup = renderToStaticMarkup(<LoadingIndicator label="Loading your household…" size="screen" />);
    const inlineMarkup = renderToStaticMarkup(<LoadingIndicator label="Saving…" size="inline" />);
    expect(screenMarkup).toContain('/in-cash-out-loading.png');
    expect(inlineMarkup).toContain('/in-cash-out-loading-128.png');
  });
});
