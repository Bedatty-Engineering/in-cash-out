import { Client } from 'pg';
import { describe, expect, it } from 'vitest';

import { LOCAL_SEED_IDENTITIES, LOCAL_SEED_HOUSEHOLDS, runSeed } from '../src/seed.js';

const databaseUrl = process.env['DATABASE_URL'];
const applicationDatabaseUrl = process.env['APP_DATABASE_URL'];
const authUrl = process.env['AUTH_INTERNAL_URL'];
const jwtSecret = process.env['GOTRUE_JWT_SECRET'];
const seedPassword = process.env['LOCAL_SEED_PASSWORD'];

if (
  databaseUrl === undefined ||
  applicationDatabaseUrl === undefined ||
  authUrl === undefined ||
  jwtSecret === undefined ||
  seedPassword === undefined
) {
  throw new Error('Local seed integration configuration is incomplete');
}

async function countSeedData(): Promise<{ readonly members: number; readonly transactions: number }> {
  const client = new Client({ connectionString: databaseUrl });
  await client.connect();
  try {
    const [members, transactions] = await Promise.all([
      client.query<{ readonly count: string }>(
        'SELECT count(*)::text AS count FROM household_members WHERE household_id = ANY($1::uuid[])',
        [LOCAL_SEED_HOUSEHOLDS.map((household) => household.id)],
      ),
      client.query<{ readonly count: string }>(
        `SELECT count(*)::text AS count FROM transactions
         WHERE id IN (
           '10000000-0000-4000-8000-000000000001',
           '10000000-0000-4000-8000-000000000002',
           '20000000-0000-4000-8000-000000000001'
         )`,
      ),
    ]);
    return {
      members: Number(members.rows[0]?.count),
      transactions: Number(transactions.rows[0]?.count),
    };
  } finally {
    await client.end();
  }
}

describe('local sample seed', () => {
  it('is repeatable, creates valid logins, and preserves isolated household data', async () => {
    const options = {
      applicationDatabaseUrl,
      authUrl,
      databaseUrl,
      jwtSecret,
      password: seedPassword,
    };
    const first = await runSeed(options);
    const firstCounts = await countSeedData();
    const second = await runSeed(options);
    const secondCounts = await countSeedData();

    expect(first).toMatchObject({ users: 3, households: 2 });
    expect(second).toEqual(first);
    expect(secondCounts).toEqual(firstCounts);
    expect(firstCounts).toMatchObject({ members: 3, transactions: 3 });

    for (const identity of LOCAL_SEED_IDENTITIES) {
      const response = await fetch(`${authUrl}/token?grant_type=password`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ email: identity.email, password: seedPassword }),
      });
      expect(response.ok).toBe(true);
      const session = (await response.json()) as {
        readonly access_token?: string;
        readonly user?: { readonly email?: string; readonly id?: string };
      };
      expect(session.user?.email).toBe(identity.email);
      expect(session.user?.id).toBe(first.userIds[identity.email]);
      const payload = session.access_token?.split('.')[1];
      expect(payload).toBeDefined();
      const claims = JSON.parse(Buffer.from(payload!, 'base64url').toString()) as {
        readonly iss?: string;
        readonly role?: string;
      };
      expect(claims.role).toBe('authenticated');
      expect(claims.iss).toBe(`${process.env['API_EXTERNAL_URL']}/auth/v1`);
    }
  }, 30_000);
});
