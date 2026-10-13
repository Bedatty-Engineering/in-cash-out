import { z } from 'zod';

import { problemResponse } from '../../../../server/problem';
import { requestAuthSession, setSessionCookies } from '../../../../server/session';

const credentialsSchema = z.object({
  email: z.string().email().max(320),
  password: z.string().min(1).max(1024),
}).strict();

export async function POST(request: Request): Promise<Response> {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return problemResponse({ status: 400, title: 'Invalid login request' });
  }
  const credentials = credentialsSchema.safeParse(body);
  if (!credentials.success) return problemResponse({ status: 400, title: 'Invalid login request' });
  const session = await requestAuthSession('password', credentials.data);
  if (session === undefined) return problemResponse({ status: 401, title: 'Email or password is incorrect' });
  return setSessionCookies(Response.json({ user: session.user }), session);
}
