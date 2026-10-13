import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';

import { AuthForm } from '../../src/components/auth-form.js';

describe('AuthForm', () => {
  it('renders labeled email and password controls without exposing tokens', () => {
    const markup = renderToStaticMarkup(<AuthForm nextPath="/transactions" />);
    expect(markup).toContain('for="email"');
    expect(markup).toContain('for="password"');
    expect(markup).toContain('autoComplete="current-password"');
    expect(markup).not.toContain('access_token');
    expect(markup).toContain('href="/forgot-password"');
  });
});
