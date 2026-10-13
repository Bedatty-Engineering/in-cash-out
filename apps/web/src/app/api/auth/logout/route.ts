import { clearSessionCookies, readCookie } from '../../../../server/session';

export async function POST(request: Request): Promise<Response> {
  const accessToken = readCookie(request, 'access_token');
  const authUrl = process.env['AUTH_INTERNAL_URL'];
  if (accessToken !== undefined && authUrl !== undefined) {
    await fetch(`${authUrl.replace(/\/$/, '')}/logout`, {
      method: 'POST',
      headers: { authorization: `Bearer ${accessToken}` },
      cache: 'no-store',
    }).catch(() => undefined);
  }
  return clearSessionCookies(new Response(null, { status: 204 }));
}
