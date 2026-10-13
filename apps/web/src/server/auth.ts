const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export interface AuthenticationOptions {
  readonly audience: string;
  readonly issuer: string;
  readonly jwtSecret: string;
}

export interface AuthenticatedUser {
  readonly email?: string;
  readonly name?: string;
  readonly userId: string;
}

export class AuthenticationError extends Error {
  readonly status = 401;

  constructor() {
    super('Authentication required');
    this.name = 'AuthenticationError';
  }
}

function decodeJson(value: string): unknown {
  return JSON.parse(new TextDecoder().decode(decodeBase64Url(value))) as unknown;
}

function decodeBase64Url(value: string): ArrayBuffer {
  const base64 = value.replaceAll('-', '+').replaceAll('_', '/');
  const binary = atob(base64.padEnd(Math.ceil(base64.length / 4) * 4, '='));
  const bytes = Uint8Array.from(binary, (character) => character.charCodeAt(0));
  const buffer = new ArrayBuffer(bytes.length);
  new Uint8Array(buffer).set(bytes);
  return buffer;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isAudience(value: unknown, expected: string): boolean {
  return value === expected || (Array.isArray(value) && value.includes(expected));
}

export async function authenticateRequest(
  request: Request,
  options: AuthenticationOptions,
  nowSeconds = Math.floor(Date.now() / 1_000),
): Promise<AuthenticatedUser> {
  const authorization = request.headers.get('authorization');
  const match = authorization?.match(/^Bearer (\S+)$/i);
  if (match?.[1] === undefined) throw new AuthenticationError();

  const parts = match[1].split('.');
  if (parts.length !== 3 || parts.some((part) => part.length === 0)) throw new AuthenticationError();

  try {
    const [encodedHeader, encodedPayload, encodedSignature] = parts;
    if (encodedHeader === undefined || encodedPayload === undefined || encodedSignature === undefined) {
      throw new AuthenticationError();
    }
    const header = decodeJson(encodedHeader);
    const claims = decodeJson(encodedPayload);
    if (!isRecord(header) || header['alg'] !== 'HS256' || !isRecord(claims)) {
      throw new AuthenticationError();
    }

    const key = await crypto.subtle.importKey(
      'raw',
      new TextEncoder().encode(options.jwtSecret),
      { name: 'HMAC', hash: 'SHA-256' },
      false,
      ['verify'],
    );
    const signatureIsValid = await crypto.subtle.verify(
      'HMAC', key, decodeBase64Url(encodedSignature), new TextEncoder().encode(`${encodedHeader}.${encodedPayload}`),
    );
    if (!signatureIsValid) {
      throw new AuthenticationError();
    }

    const expiresAt = claims['exp'];
    const notBefore = claims['nbf'];
    const subject = claims['sub'];
    if (
      claims['iss'] !== options.issuer ||
      !isAudience(claims['aud'], options.audience) ||
      typeof expiresAt !== 'number' || !Number.isFinite(expiresAt) || expiresAt <= nowSeconds ||
      (typeof notBefore === 'number' && notBefore > nowSeconds) ||
      typeof subject !== 'string' || !uuidPattern.test(subject) ||
      claims['role'] !== 'authenticated'
    ) {
      throw new AuthenticationError();
    }
    const email = claims['email'];
    const userMetadata = claims['user_metadata'];
    const displayName = isRecord(userMetadata)
      ? [userMetadata['full_name'], userMetadata['name'], userMetadata['display_name']]
        .find((value): value is string => typeof value === 'string' && value.trim().length > 0 && value.trim().length <= 100)
        ?.trim()
      : undefined;
    return {
      ...(typeof email === 'string' ? { email } : {}),
      ...(displayName === undefined ? {} : { name: displayName }),
      userId: subject.toLowerCase(),
    };
  } catch (error: unknown) {
    if (error instanceof AuthenticationError) throw error;
    throw new AuthenticationError();
  }
}

export function authenticateApiRequest(request: Request): Promise<AuthenticatedUser> {
  const apiExternalUrl = process.env['API_EXTERNAL_URL'];
  const jwtSecret = process.env['GOTRUE_JWT_SECRET'];
  const audience = process.env['GOTRUE_JWT_AUD'];
  if (apiExternalUrl === undefined || jwtSecret === undefined || audience === undefined) {
    throw new Error('Authentication environment is incomplete');
  }
  const authorization = request.headers.get('authorization');
  const cookieToken = request.headers.get('cookie')
    ?.split(';')
    .map((entry) => entry.trim())
    .find((entry) => entry.startsWith('access_token='))
    ?.slice('access_token='.length);
  const authenticatedRequest = authorization === null && cookieToken !== undefined
    ? new Request(request.url, { headers: { authorization: `Bearer ${cookieToken}` } })
    : request;
  return authenticateRequest(authenticatedRequest, {
    audience,
    issuer: `${apiExternalUrl.replace(/\/$/, '')}/auth/v1`,
    jwtSecret,
  });
}
