import { accountCreateSchema, accountQuerySchema } from '@in-cash-out/contracts/account';

import { invalidRequest, readJson, requireHouseholdRole, withApiUser } from '../../../../server/resources';
import { accountDto, accountSelectColumns } from '../../../../server/account-dto';

export async function GET(request: Request): Promise<Response> {
  return withApiUser(request, async (client) => {
    const input = accountQuerySchema.safeParse(Object.fromEntries(new URL(request.url).searchParams));
    if (!input.success) return invalidRequest();
    await requireHouseholdRole(client, input.data.householdId, false);
    const result = await client.query<Record<string, unknown>>(
      `SELECT ${accountSelectColumns}
       FROM accounts a LEFT JOIN account_opening_snapshots o ON o.account_id = a.id
       WHERE a.household_id = $1 AND a.deleted_at IS NULL
       ORDER BY a.name ASC, a.id ASC LIMIT $2 OFFSET $3`,
      [input.data.householdId, input.data.limit, input.data.offset],
    );
    return Response.json(result.rows.map(accountDto));
  });
}

export async function POST(request: Request): Promise<Response> {
  return withApiUser(request, async (client) => {
    const input = accountCreateSchema.safeParse(await readJson(request));
    if (!input.success) return invalidRequest();
    await requireHouseholdRole(client, input.data.householdId, true);
    const result = await client.query<Record<string, unknown>>(
      `INSERT INTO accounts (household_id, name, type, balance_class)
       VALUES ($1, $2, $3, $4)
       RETURNING id, name, type, balance_class, active, created_at, updated_at`,
      [input.data.householdId, input.data.name, input.data.type, input.data.balanceClass ?? null],
    );
    return Response.json(accountDto(result.rows[0] ?? {}), { status: 201 });
  });
}
