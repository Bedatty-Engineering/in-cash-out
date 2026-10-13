import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';

import { ConfirmationDialog } from '../../src/components/confirmation-dialog.js';

describe('ConfirmationDialog', () => {
  it('renders an accessible in-app confirmation with contextual actions', () => {
    const markup = renderToStaticMarkup(<ConfirmationDialog
      request={{ title: 'Remove transaction?', message: 'Remove this transaction from the active list?', confirmLabel: 'Remove', cancelLabel: 'Cancel', tone: 'danger' }}
      onCancel={() => undefined}
      onConfirm={() => undefined}
    />);

    expect(markup).toContain('role="dialog"');
    expect(markup).toContain('aria-modal="true"');
    expect(markup).toContain('Remove transaction?');
    expect(markup).toContain('Remove this transaction from the active list?');
    expect(markup).toContain('class="button button-danger"');
    expect(markup).toContain('>Cancel</button>');
    expect(markup).toContain('>Remove</button>');
  });
});
