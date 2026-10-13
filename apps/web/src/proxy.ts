import { NextResponse, type NextRequest } from 'next/server';

import { authenticateRequest, type AuthenticationOptions } from './server/auth';
import { clearSessionCookies, readCookie, requestAuthSession, setSessionCookies } from './server/session';

const publicBrandAssets = new Set([
  '/favicon-32.png',
  '/icon-192.png',
  '/in-cash-out-logo.png',
  '/in-cash-out-symbol.png',
  '/in-cash-out-loading.png',
  '/in-cash-out-loading-128.png',
  '/in-cash-out-loading-256.png',
]);
const publicRecoveryPages = new Set(['/forgot-password', '/reset-password']);

function authenticationOptions(): AuthenticationOptions {
  const apiExternalUrl = process.env['API_EXTERNAL_URL'];
  const jwtSecret = process.env['GOTRUE_JWT_SECRET'];
  const audience = process.env['GOTRUE_JWT_AUD'];
  if (apiExternalUrl === undefined || jwtSecret === undefined || audience === undefined) {
    throw new Error('Authentication environment is incomplete');
  }
  return { audience, issuer: `${apiExternalUrl.replace(/\/$/, '')}/auth/v1`, jwtSecret };
}

function tokenRequest(request: NextRequest, token: string): Request {
  return new Request(request.url, { headers: { authorization: `Bearer ${token}` } });
}

export async function proxy(request: NextRequest): Promise<NextResponse> {
  if (publicBrandAssets.has(request.nextUrl.pathname)) return NextResponse.next();
  if (publicRecoveryPages.has(request.nextUrl.pathname)) return NextResponse.next();

  const isLoginPage = request.nextUrl.pathname === '/login';
  const accessToken = readCookie(request, 'access_token');
  const refreshToken = readCookie(request, 'refresh_token');
  let authenticated = false;
  if (accessToken !== undefined) {
    try {
      await authenticateRequest(tokenRequest(request, accessToken), authenticationOptions());
      authenticated = true;
    } catch {
      authenticated = false;
    }
  }

  if (authenticated) {
    return isLoginPage ? NextResponse.redirect(new URL('/', request.url)) : NextResponse.next();
  }

  if (refreshToken !== undefined) {
    const session = await requestAuthSession('refresh_token', { refresh_token: refreshToken });
    if (session !== undefined) {
      if (isLoginPage) return setSessionCookies(NextResponse.redirect(new URL('/', request.url)), session) as NextResponse;
      return setSessionCookies(NextResponse.next(), session) as NextResponse;
    }
  }

  if (isLoginPage) return NextResponse.next();
  const loginUrl = new URL('/login', request.url);
  loginUrl.searchParams.set('next', `${request.nextUrl.pathname}${request.nextUrl.search}`);
  return clearSessionCookies(NextResponse.redirect(loginUrl)) as NextResponse;
}

export const config = {
  matcher: ['/((?!api|_next/static|_next/image|favicon.ico).*)'],
};
