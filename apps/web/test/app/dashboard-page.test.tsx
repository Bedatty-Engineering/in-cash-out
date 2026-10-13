import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';

import DashboardPage from '../../src/app/(protected)/dashboard/page.js';

describe('dashboard page layout', () => {
  it('starts with a shared page heading and a segmented monthly/annual view selector', () => {
    const markup = renderToStaticMarkup(<DashboardPage />);

    expect(markup).toContain('class="content dashboard-page"');
    expect(markup).toContain('<h1>Dashboard</h1>');
    expect(markup).toContain('class="dashboard-mode"');
    expect(markup).toContain('aria-current="page"');
    expect(markup).toContain('Monthly');
    expect(markup).toContain('Annual');
    expect(markup.indexOf('<h1>Dashboard</h1>')).toBeLessThan(markup.indexOf('class="dashboard-mode"'));
  });
});
