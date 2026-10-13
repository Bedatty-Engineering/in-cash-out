import { z } from 'zod';

import { problemResponse } from '../../../../server/problem';

const updatePasswordSchema = z.object({
  accessToken: z.string().min(1).max(4096),
  password: z.string().min(1).max(1024),
}).strict();

export async function POST(request: Request): Promise<Response> {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return problemResponse({ status: 400, title: 'Invalid password update' });
  }

  const parsed = updatePasswordSchema.safeParse(body);
  if (!parsed.success) return problemResponse({ status: 400, title: 'Invalid password update' });

  const authUrl = process.env['AUTH_INTERNAL_URL'];
  if (authUrl === undefined) return problemResponse({ status: 503, title: 'Password update is unavailable' });

  try {
    const response = await fetch(`${authUrl.replace(/\/$/, '')}/user`, {
      method: 'PUT',
      headers: {
        'content-type': 'application/json',
        authorization: `Bearer ${parsed.data.accessToken}`,
      },
      body: JSON.stringify({ password: parsed.data.password }),
      cache: 'no-store',
    });

    if (response.status === 401 || response.status === 403) {
      return problemResponse({ status: 401, title: 'Recovery link is invalid or expired' });
    }
    if (response.status === 422) return problemResponse({ status: 400, title: 'Password was rejected' });
    if (!response.ok) return problemResponse({ status: 502, title: 'Password could not be updated' });
    return new Response(null, { status: 204 });
  } catch {
    return problemResponse({ status: 503, title: 'Password update is unavailable' });
  }
}
