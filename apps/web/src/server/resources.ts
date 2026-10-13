import type { PoolClient } from 'pg';

import { authenticateApiRequest, AuthenticationError } from './auth';
import type { AuthenticatedUser } from './auth';
import { withUserDatabaseContext } from './database';
import { problemResponse } from './problem';

export class ApiError extends Error {
  constructor(readonly status: number, readonly title: string, readonly code?: string) {
    super(title);
    this.name = 'ApiError';
  }
}

export async function readJson(request: Request): Promise<unknown> {
  try {
    return await request.json();
  } catch {
    throw new ApiError(400, 'Invalid JSON body');
  }
}

export function parseQuery(request: Request): URLSearchParams {
  return new URL(request.url).searchParams;
}

export async function withApiUser(
  request: Request,
  operation: (client: PoolClient, user: AuthenticatedUser) => Promise<Response>,
): Promise<Response> {
  try {
    const user = await authenticateApiRequest(request);
    return await withUserDatabaseContext(user, (client) => operation(client, user));
  } catch (error: unknown) {
    if (error instanceof AuthenticationError) {
      return problemResponse({ status: 401, title: 'Authentication required' });
    }
    if (error instanceof ApiError) {
      return problemResponse({
        ...(error.code === undefined ? {} : { code: error.code }),
        status: error.status,
        title: error.title,
      });
    }
    if (typeof error === 'object' && error !== null && 'code' in error && error.code === '23503') {
      return problemResponse({ status: 400, title: 'Invalid related resource' });
    }
    if (typeof error === 'object' && error !== null && 'code' in error && error.code === '23514') {
      return problemResponse({ status: 400, title: 'Request validation failed' });
    }
    if (typeof error === 'object' && error !== null && 'code' in error && error.code === '42501') {
      return problemResponse({ status: 403, title: 'Insufficient permissions' });
    }
    if (typeof error === 'object' && error !== null && 'code' in error &&
      (error.code === '23505' || error.code === '40001' || error.code === '40P01')) {
      return problemResponse({ status: 409, title: 'Concurrent resource conflict' });
    }
    return problemResponse({ status: 500, title: 'Internal server error' });
  }
}

export async function requireHouseholdRole(
  client: PoolClient,
  householdId: string,
  administratorOnly: boolean,
): Promise<void> {
  const membership = await client.query<{ readonly role: string }>(
    `SELECT role FROM household_members
     WHERE household_id = $1
       AND user_id = current_setting('request.jwt.claim.sub', true)::uuid`,
    [householdId],
  );
  const role = membership.rows[0]?.role;
  if (role === undefined) throw new ApiError(404, 'Household not found');
  if (administratorOnly && role !== 'administrator') throw new ApiError(403, 'Administrator role required');
}

export function invalidRequest(): Response {
  return problemResponse({ status: 400, title: 'Request validation failed' });
}

export function notFound(): Response {
  return problemResponse({ status: 404, title: 'Resource not found' });
}
