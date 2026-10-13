import { problemResponse } from '../../../../server/problem';
import { clearSessionCookies, readCookie, requestAuthSession, setSessionCookies } from '../../../../server/session';

export async function POST(request: Request): Promise<Response> {
  const refreshToken = readCookie(request, 'refresh_token');
  if (refreshToken === undefined) {
    return clearSessionCookies(problemResponse({ status: 401, title: 'Session expired' }));
  }
  const session = await requestAuthSession('refresh_token', { refresh_token: refreshToken });
  if (session === undefined) {
    return clearSessionCookies(problemResponse({ status: 401, title: 'Session expired' }));
  }
  return setSessionCookies(Response.json({ user: session.user }), session);
}
