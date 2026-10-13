import { afterEach, describe, expect, it, vi } from 'vitest';

import { POST as login } from '../../src/app/api/auth/login/route.js';
import { POST as recover } from '../../src/app/api/auth/recover/route.js';
import { POST as updatePassword } from '../../src/app/api/auth/password/route.js';
import { POST as refresh } from '../../src/app/api/auth/refresh/route.js';
import { POST as logout } from '../../src/app/api/auth/logout/route.js';

const tokenResponse = {
  access_token: 'sample-access-token',
  refresh_token: 'sample-refresh-token',
  expires_in: 3600,
  token_type: 'bearer',
  user: { id: '10000000-0000-4000-8000-000000000001', email: 'he@local.example.invalid' },
};

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

describe('local authentication routes', () => {
  it('requests recovery without revealing whether an email has an account', async () => {
    vi.stubEnv('AUTH_INTERNAL_URL', 'http://auth:9999');
    vi.stubEnv('GOTRUE_SITE_URL', 'http://localhost:3000');
    const fetcher = vi.fn(async () => new Response(null, { status: 200 }));
    vi.stubGlobal('fetch', fetcher);

    const response = await recover(new Request('http://localhost/api/auth/recover', {
      method: 'POST', body: JSON.stringify({ email: 'member@example.invalid' }),
      headers: { 'content-type': 'application/json' },
    }));

    expect(response.status).toBe(202);
    expect(fetcher).toHaveBeenCalledWith(
      'http://auth:9999/recover?redirect_to=http%3A%2F%2Flocalhost%3A3000%2Freset-password',
      expect.objectContaining({ method: 'POST', body: JSON.stringify({ email: 'member@example.invalid' }) }),
    );
    expect(await response.json()).toEqual({ accepted: true });
  });

  it('updates the password using only a recovery access token and never returns it', async () => {
    vi.stubEnv('AUTH_INTERNAL_URL', 'http://auth:9999');
    const fetcher = vi.fn(async () => Response.json({ id: 'member-id' }));
    vi.stubGlobal('fetch', fetcher);

    const response = await updatePassword(new Request('http://localhost/api/auth/password', {
      method: 'POST', body: JSON.stringify({ accessToken: 'recovery-access-token', password: 'NewLocalPassword123!' }),
      headers: { 'content-type': 'application/json' },
    }));

    expect(response.status).toBe(204);
    expect(fetcher).toHaveBeenCalledWith('http://auth:9999/user', expect.objectContaining({
      method: 'PUT',
      headers: { 'content-type': 'application/json', authorization: 'Bearer recovery-access-token' },
      body: JSON.stringify({ password: 'NewLocalPassword123!' }),
    }));
    expect(await response.text()).toBe('');
  });

  it('rejects an expired recovery token without forwarding GoTrue details', async () => {
    vi.stubEnv('AUTH_INTERNAL_URL', 'http://auth:9999');
    vi.stubGlobal('fetch', vi.fn(async () => Response.json({ message: 'Sensitive token detail' }, { status: 401 })));

    const response = await updatePassword(new Request('http://localhost/api/auth/password', {
      method: 'POST', body: JSON.stringify({ accessToken: 'expired-synthetic-token', password: 'synthetic-password' }),
      headers: { 'content-type': 'application/json' },
    }));

    expect(response.status).toBe(401);
    expect(await response.text()).not.toContain('Sensitive token detail');
  });

  it('exchanges credentials with GoTrue and sets HttpOnly session cookies', async () => {
    vi.stubEnv('AUTH_INTERNAL_URL', 'http://auth:9999');
    vi.stubEnv('APP_ENV', 'local');
    const fetcher = vi.fn(async () => Response.json(tokenResponse));
    vi.stubGlobal('fetch', fetcher);

    const response = await login(new Request('http://localhost/api/auth/login', {
      method: 'POST', body: JSON.stringify({ email: 'he@local.example.invalid', password: 'SampleLocalPassword' }),
      headers: { 'content-type': 'application/json' },
    }));

    expect(response.status).toBe(200);
    expect(fetcher).toHaveBeenCalledWith('http://auth:9999/token?grant_type=password', expect.any(Object));
    expect(response.headers.get('set-cookie')).toContain('HttpOnly');
    expect(response.headers.get('set-cookie')).toContain('SameSite=Lax');
    expect(response.headers.get('set-cookie')).not.toContain('Secure');
    expect(await response.json()).toEqual({ user: tokenResponse.user });
  });

  it('does not disclose GoTrue login errors', async () => {
    vi.stubEnv('AUTH_INTERNAL_URL', 'http://auth:9999');
    vi.stubGlobal('fetch', vi.fn(async () => Response.json({ message: 'Sensitive auth detail' }, { status: 400 })));
    const response = await login(new Request('http://localhost/api/auth/login', {
      method: 'POST', body: JSON.stringify({ email: 'unknown@example.invalid', password: 'incorrect' }),
      headers: { 'content-type': 'application/json' },
    }));
    expect(response.status).toBe(401);
    expect(await response.text()).not.toContain('Sensitive auth detail');
  });

  it('rotates both cookies using the refresh token', async () => {
    vi.stubEnv('AUTH_INTERNAL_URL', 'http://auth:9999');
    vi.stubEnv('APP_ENV', 'local');
    const fetcher = vi.fn(async () => Response.json(tokenResponse));
    vi.stubGlobal('fetch', fetcher);
    const response = await refresh(new Request('http://localhost/api/auth/refresh', {
      method: 'POST', headers: { cookie: 'refresh_token=sample-refresh-token' },
    }));
    expect(response.status).toBe(200);
    expect(fetcher).toHaveBeenCalledWith('http://auth:9999/token?grant_type=refresh_token', expect.any(Object));
    expect(response.headers.get('set-cookie')).toContain('sample-access-token');
    expect(response.headers.get('set-cookie')).toContain('sample-refresh-token');
  });

  it('always clears local cookies when logging out, even if revocation fails', async () => {
    vi.stubEnv('AUTH_INTERNAL_URL', 'http://auth:9999');
    vi.stubGlobal('fetch', vi.fn(async () => new Response(null, { status: 401 })));
    const response = await logout(new Request('http://localhost/api/auth/logout', {
      method: 'POST', headers: { cookie: 'access_token=sample-access-token; refresh_token=sample-refresh-token' },
    }));
    expect(response.status).toBe(204);
    expect(response.headers.get('set-cookie')).toContain('Max-Age=0');
  });
});
