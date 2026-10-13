import { z } from 'zod';

import { problemResponse } from '../../../../server/problem';

const recoveryRequestSchema = z.object({ email: z.string().email().max(320) }).strict();

export async function POST(request: Request): Promise<Response> {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return problemResponse({ status: 400, title: 'Invalid recovery request' });
  }

  const parsed = recoveryRequestSchema.safeParse(body);
  if (!parsed.success) return problemResponse({ status: 400, title: 'Invalid recovery request' });

  const authUrl = process.env['AUTH_INTERNAL_URL'];
  const siteUrl = process.env['GOTRUE_SITE_URL'];
  if (authUrl === undefined || siteUrl === undefined) {
    return problemResponse({ status: 503, title: 'Password recovery is unavailable' });
  }

  const redirectTo = `${siteUrl.replace(/\/$/, '')}/reset-password`;
  try {
    const response = await fetch(
      `${authUrl.replace(/\/$/, '')}/recover?redirect_to=${encodeURIComponent(redirectTo)}`,
      {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ email: parsed.data.email }),
        cache: 'no-store',
      },
    );

    if (response.status >= 500 || response.status === 429) {
      return problemResponse({ status: 503, title: 'Password recovery is unavailable' });
    }

    return Response.json({ accepted: true }, { status: 202 });
  } catch {
    return problemResponse({ status: 503, title: 'Password recovery is unavailable' });
  }
}
