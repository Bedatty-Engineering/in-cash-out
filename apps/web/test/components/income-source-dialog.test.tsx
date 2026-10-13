import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';

import { IncomeSourceDialog } from '../../src/components/income-source-dialog.js';

describe('income source dialog', () => {
  it('renders as a labelled modal with explicit close and save actions', () => {
    const markup = renderToStaticMarkup(<IncomeSourceDialog title="Add income source" onClose={() => undefined}>
      <p>Income fields</p>
      <button type="submit">Save income details</button>
    </IncomeSourceDialog>);

    expect(markup).toContain('role="dialog"');
    expect(markup).toContain('aria-modal="true"');
    expect(markup).toContain('aria-labelledby=');
    expect(markup).toContain('Income fields');
    expect(markup).toContain('Save income details');
    expect(markup).toContain('aria-label="Close"');
    expect(markup).toContain('icon-button-danger');
  });
});
