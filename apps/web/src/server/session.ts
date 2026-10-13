export interface AuthSession {
  readonly accessToken: string;
  readonly expiresIn: number;
  readonly refreshToken: string;
  readonly user: { readonly email: string; readonly id: string };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export function readCookie(request: Request, name: string): string | undefined {
  const cookieHeader = request.headers.get('cookie');
  if (cookieHeader === null) return undefined;
  for (const entry of cookieHeader.split(';')) {
    const separator = entry.indexOf('=');
    if (separator < 0 || entry.slice(0, separator).trim() !== name) continue;
    try {
      return decodeURIComponent(entry.slice(separator + 1).trim());
    } catch {
      return undefined;
    }
  }
  return undefined;
}

export async function requestAuthSession(
  grantType: 'password' | 'refresh_token',
  payload: Record<string, string>,
): Promise<AuthSession | undefined> {
  const authUrl = process.env['AUTH_INTERNAL_URL'];
  if (authUrl === undefined) throw new Error('AUTH_INTERNAL_URL is required');
  let response: Response;
  try {
    response = await fetch(`${authUrl.replace(/\/$/, '')}/token?grant_type=${grantType}`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(payload),
      cache: 'no-store',
    });
  } catch {
    return undefined;
  }
  if (!response.ok) return undefined;
  const value: unknown = await response.json();
  if (!isRecord(value) || !isRecord(value['user'])) return undefined;
  const accessToken = value['access_token'];
  const refreshToken = value['refresh_token'];
  const expiresIn = value['expires_in'];
  const id = value['user']['id'];
  const email = value['user']['email'];
  if (
    typeof accessToken !== 'string' || typeof refreshToken !== 'string' ||
    typeof expiresIn !== 'number' || !Number.isSafeInteger(expiresIn) || expiresIn <= 0 ||
    typeof id !== 'string' || typeof email !== 'string'
  ) return undefined;
  return { accessToken, expiresIn, refreshToken, user: { email, id } };
}

function cookie(name: string, value: string, maxAge: number): string {
  const secure = process.env['APP_ENV'] === 'local' ? '' : '; Secure';
  return `${name}=${encodeURIComponent(value)}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAge}${secure}`;
}

export function setSessionCookies(response: Response, session: AuthSession): Response {
  response.headers.append('set-cookie', cookie('access_token', session.accessToken, session.expiresIn));
  response.headers.append('set-cookie', cookie('refresh_token', session.refreshToken, 60 * 60 * 24 * 30));
  return response;
}

export function clearSessionCookies(response: Response): Response {
  response.headers.append('set-cookie', cookie('access_token', '', 0));
  response.headers.append('set-cookie', cookie('refresh_token', '', 0));
  return response;
}
