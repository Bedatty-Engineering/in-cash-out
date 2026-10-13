import { createHash } from 'node:crypto';

import type { PoolClient } from 'pg';

import { ApiError } from './resources';

interface StoredResponse {
  readonly body: unknown;
  readonly status: number;
}

function canonicalJson(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(',')}]`;
  if (typeof value === 'object' && value !== null) {
    const entries = Object.entries(value as Record<string, unknown>).sort(([left], [right]) => left.localeCompare(right, 'en'));
    return `{${entries.map(([key, entry]) => `${JSON.stringify(key)}:${canonicalJson(entry)}`).join(',')}}`;
  }
  return JSON.stringify(value);
}

function hashPayload(payload: unknown): string {
  return createHash('sha256').update(canonicalJson(payload)).digest('hex');
}

export async function withIdempotency(
  client: PoolClient,
  request: Request,
  input: {
    readonly actorId: string;
    readonly householdId: string;
    readonly operation: string;
    readonly payload: unknown;
  },
  execute: () => Promise<Response>,
): Promise<Response> {
  const key = request.headers.get('idempotency-key');
  if (key === null) return execute();
  if (key.trim().length === 0 || key.length > 255) throw new ApiError(400, 'Invalid idempotency key');

  const payloadHash = hashPayload(input.payload);
  const lockIdentity = [input.householdId, input.actorId, input.operation, key].join(':');
  await client.query('SELECT pg_advisory_xact_lock(hashtextextended($1, 0))', [lockIdentity]);
  const existing = await client.query<{ readonly payload_hash: string; readonly response_status: number; readonly response_body: StoredResponse }>(
    `SELECT payload_hash, response_status, response_body
     FROM idempotency_keys WHERE household_id = $1 AND actor_id = $2 AND operation = $3 AND key = $4`,
    [input.householdId, input.actorId, input.operation, key],
  );
  const record = existing.rows[0];
  if (record !== undefined) {
    if (record.payload_hash !== payloadHash) throw new ApiError(409, 'Idempotency key conflicts with another request');
    return record.response_status === 204
      ? new Response(null, { status: 204 })
      : Response.json(record.response_body.body, { status: record.response_status });
  }

  const response = await execute();
  if (response.status < 200 || response.status >= 300) return response;
  const body = response.status === 204 ? null : await response.clone().json();
  const stored: StoredResponse = { body, status: response.status };
  await client.query(
    `INSERT INTO idempotency_keys
       (household_id, actor_id, operation, key, payload_hash, response_status, response_body)
     VALUES ($1, $2, $3, $4, $5, $6, $7::jsonb)`,
    [input.householdId, input.actorId, input.operation, key, payloadHash, response.status, JSON.stringify(stored)],
  );
  return response;
}
