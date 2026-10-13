import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';

import { ForgotPasswordForm } from '../../src/components/forgot-password-form.js';
import { ResetPasswordForm } from '../../src/components/reset-password-form.js';

describe('password recovery forms', () => {
  it('lets a user request a private password reset link', () => {
    const markup = renderToStaticMarkup(<ForgotPasswordForm />);
    expect(markup).toContain('name="email"');
    expect(markup).toContain('type="email"');
    expect(markup).toContain('autoComplete="email"');
  });

  it('collects a replacement password without rendering recovery tokens', () => {
    const markup = renderToStaticMarkup(<ResetPasswordForm />);
    expect(markup).toContain('autoComplete="new-password"');
    expect(markup).not.toContain('access_token');
  });
});
