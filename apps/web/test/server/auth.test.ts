import { createHmac } from 'node:crypto';

import { describe, expect, it } from 'vitest';

import { authenticateApiRequest, authenticateRequest } from '../../src/server/auth.js';

const secret = 'test-only-secret-with-enough-entropy';
const issuer = 'http://localhost:9999/auth/v1';

function token(claims: Record<string, unknown>, signingSecret = secret): string {
  const header = Buffer.from(JSON.stringify({ alg: 'HS256', typ: 'JWT' })).toString('base64url');
  const payload = Buffer.from(JSON.stringify(claims)).toString('base64url');
  const message = `${header}.${payload}`;
  const signature = createHmac('sha256', signingSecret).update(message).digest('base64url');
  return `${message}.${signature}`;
}

function validClaims(): Record<string, unknown> {
  return {
    aud: 'authenticated',
    exp: Math.floor(Date.now() / 1_000) + 60,
    iss: issuer,
    role: 'authenticated',
    sub: '10000000-0000-4000-8000-000000000001',
  };
}

describe('authenticateRequest', () => {
  it('validates a signed access token and returns its user identity', async () => {
    const request = new Request('http://localhost/api/v1/accounts', {
      headers: { authorization: `Bearer ${token(validClaims())}` },
    });

    await expect(
      authenticateRequest(request, { issuer, jwtSecret: secret, audience: 'authenticated' }),
    ).resolves.toEqual({ userId: '10000000-0000-4000-8000-000000000001' });
  });

  it('returns a validated display name from user metadata when available', async () => {
    const request = new Request('http://localhost/api/v1/accounts', {
      headers: { authorization: `Bearer ${token({ ...validClaims(), user_metadata: { full_name: 'Casey Example' } })}` },
    });

    await expect(
      authenticateRequest(request, { issuer, jwtSecret: secret, audience: 'authenticated' }),
    ).resolves.toEqual({ name: 'Casey Example', userId: '10000000-0000-4000-8000-000000000001' });
  });

  it.each([
    ['missing token', undefined],
    ['malformed token', 'Bearer not.a.jwt'],
    ['wrong signature', `Bearer ${token(validClaims(), 'wrong-secret')}`],
    ['wrong issuer', `Bearer ${token({ ...validClaims(), iss: 'https://attacker.invalid' })}`],
    ['wrong audience', `Bearer ${token({ ...validClaims(), aud: 'service_role' })}`],
    ['expired token', `Bearer ${token({ ...validClaims(), exp: 1 })}`],
    ['invalid subject', `Bearer ${token({ ...validClaims(), sub: 'not-a-uuid' })}`],
    ['admin token', `Bearer ${token({ ...validClaims(), role: 'service_role' })}`],
  ])('rejects %s', async (_label, authorization) => {
    const headers = authorization === undefined ? {} : { authorization };
    const request = new Request('http://localhost/api/v1/accounts', { headers });

    await expect(
      authenticateRequest(request, { issuer, jwtSecret: secret, audience: 'authenticated' }),
    ).rejects.toMatchObject({ status: 401 });
  });
});

describe('authenticateApiRequest', () => {
  it('preserves a cookie-authenticated request body for the route handler', async () => {
    const names = ['API_EXTERNAL_URL', 'GOTRUE_JWT_SECRET', 'GOTRUE_JWT_AUD'] as const;
    const previousValues = names.map((name) => process.env[name]);
    process.env['API_EXTERNAL_URL'] = 'http://localhost:9999';
    process.env['GOTRUE_JWT_SECRET'] = secret;
    process.env['GOTRUE_JWT_AUD'] = 'authenticated';

    const payload = { description: 'Sample expense' };
    const request = new Request('http://localhost/api/v1/transactions', {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        cookie: `access_token=${token(validClaims())}`,
      },
      body: JSON.stringify(payload),
    });

    try {
      await expect(authenticateApiRequest(request)).resolves.toEqual({
        userId: '10000000-0000-4000-8000-000000000001',
      });
      await expect(request.json()).resolves.toEqual(payload);
    } finally {
      names.forEach((name, index) => {
        const previousValue = previousValues[index];
        if (previousValue === undefined) delete process.env[name];
        else process.env[name] = previousValue;
      });
    }
  });
});
