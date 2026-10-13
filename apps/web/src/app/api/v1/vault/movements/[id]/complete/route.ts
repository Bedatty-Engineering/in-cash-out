import { z } from 'zod';

import { vaultMovementCompleteSchema } from '@in-cash-out/contracts/vault';
import { ApiError, invalidRequest, notFound, readJson, requireHouseholdRole, withApiUser } from '../../../../../../../server/resources';
import { withIdempotency } from '../../../../../../../server/idempotency';

const idSchema = z.string().uuid();

export async function POST(request: Request, context: { params: Promise<{ id: string }> }): Promise<Response> {
  return withApiUser(request, async (client, user) => {
    const { id } = await context.params;
    const input = vaultMovementCompleteSchema.safeParse(await readJson(request));
    if (!idSchema.safeParse(id).success || !input.success || request.headers.get('idempotency-key') === null) return invalidRequest();
    await requireHouseholdRole(client, input.data.householdId, false);
    return withIdempotency(client, request, {
      actorId: user.userId, householdId: input.data.householdId,
      operation: `complete_vault_movement:${id}`, payload: input.data,
    }, async () => {
      const result = await client.query(
        `UPDATE vault_movements SET status = 'completed', account_id = $3, completed_at = clock_timestamp(), updated_at = clock_timestamp()
         WHERE id = $1 AND household_id = $2 AND status = 'planned' RETURNING id`,
        [id, input.data.householdId, input.data.accountId],
      );
      if (result.rows[0] === undefined) {
        const existing = await client.query<{ readonly id: string }>('SELECT id FROM vault_movements WHERE id = $1 AND household_id = $2', [id, input.data.householdId]);
        if (existing.rows[0] === undefined) return notFound();
        throw new ApiError(409, 'Only a planned Vault movement can be completed');
      }
      return Response.json({ id, status: 'completed', accountId: input.data.accountId });
    });
  });
}
