import { z } from 'zod';

import { accountQuerySchema, accountUpdateSchema } from '@in-cash-out/contracts/account';

import { ApiError, invalidRequest, notFound, readJson, requireHouseholdRole, withApiUser } from '../../../../../server/resources';
import { accountDto, accountSelectColumns } from '../../../../../server/account-dto';

const idSchema = z.string().uuid();

export async function PATCH(request: Request, context: { params: Promise<{ id: string }> }): Promise<Response> {
  return withApiUser(request, async (client) => {
    const { id } = await context.params;
    const household = accountQuerySchema.pick({ householdId: true }).safeParse(Object.fromEntries(new URL(request.url).searchParams));
    const input = accountUpdateSchema.safeParse(await readJson(request));
    if (!idSchema.safeParse(id).success || !household.success || !input.success) return invalidRequest();
    await requireHouseholdRole(client, household.data.householdId, true);
    const changes = input.data;
    if (changes.balanceClass !== undefined) {
      const current = await client.query<{ readonly balance_class: string | null; readonly confirmed: boolean }>(
        `SELECT a.balance_class, EXISTS (
           SELECT 1 FROM account_opening_snapshots o WHERE o.account_id = a.id
         ) AS confirmed
         FROM accounts a WHERE a.id = $1 AND a.household_id = $2 AND a.deleted_at IS NULL FOR UPDATE`,
        [id, household.data.householdId],
      );
      if (current.rows[0]?.confirmed && current.rows[0].balance_class !== changes.balanceClass) {
        throw new ApiError(409, 'Confirmed account class cannot be changed');
      }
    }
    const result = await client.query<Record<string, unknown>>(
      `UPDATE accounts SET
        name = COALESCE($1, name),
        type = COALESCE($2, type),
        balance_class = COALESCE($3, balance_class),
        active = COALESCE($4, active),
        updated_at = clock_timestamp()
       WHERE id = $5 AND household_id = $6 AND deleted_at IS NULL
       RETURNING id`,
      [changes.name ?? null, changes.type ?? null, changes.balanceClass ?? null, changes.active ?? null, id, household.data.householdId],
    );
    const row = result.rows[0];
    if (row === undefined) return notFound();
    const account = await client.query<Record<string, unknown>>(
      `SELECT ${accountSelectColumns} FROM accounts a
       LEFT JOIN account_opening_snapshots o ON o.account_id = a.id
       WHERE a.id = $1 AND a.household_id = $2`,
      [id, household.data.householdId],
    );
    return Response.json(accountDto(account.rows[0] ?? {}));
  });
}

export async function DELETE(request: Request, context: { params: Promise<{ id: string }> }): Promise<Response> {
  return withApiUser(request, async (client) => {
    const { id } = await context.params;
    const household = accountQuerySchema.pick({ householdId: true }).safeParse(Object.fromEntries(new URL(request.url).searchParams));
    if (!idSchema.safeParse(id).success || !household.success) return invalidRequest();
    await requireHouseholdRole(client, household.data.householdId, true);
    const result = await client.query(
      `UPDATE accounts SET deleted_at = clock_timestamp(), updated_at = clock_timestamp()
       WHERE id = $1 AND household_id = $2 AND deleted_at IS NULL`,
      [id, household.data.householdId],
    );
    return result.rowCount === 0 ? notFound() : new Response(null, { status: 204 });
  });
}
