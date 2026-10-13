import { z } from 'zod';

import { vaultMovementHouseholdQuerySchema } from '@in-cash-out/contracts/vault';
import { ApiError, invalidRequest, notFound, requireHouseholdRole, withApiUser } from '../../../../../../../server/resources';
import { withIdempotency } from '../../../../../../../server/idempotency';

const idSchema = z.string().uuid();

export async function POST(request: Request, context: { params: Promise<{ id: string }> }): Promise<Response> {
  return withApiUser(request, async (client, user) => {
    const { id } = await context.params;
    const query = vaultMovementHouseholdQuerySchema.safeParse(Object.fromEntries(new URL(request.url).searchParams));
    if (!idSchema.safeParse(id).success || !query.success || request.headers.get('idempotency-key') === null) return invalidRequest();
    await requireHouseholdRole(client, query.data.householdId, false);
    return withIdempotency(client, request, {
      actorId: user.userId, householdId: query.data.householdId,
      operation: `cancel_vault_movement:${id}`, payload: { id },
    }, async () => {
      const result = await client.query('UPDATE vault_movements SET status = \'cancelled\', updated_at = clock_timestamp() WHERE id = $1 AND household_id = $2 AND status = \'planned\' RETURNING id', [id, query.data.householdId]);
      if (result.rows[0] === undefined) {
        const existing = await client.query<{ readonly id: string }>('SELECT id FROM vault_movements WHERE id = $1 AND household_id = $2', [id, query.data.householdId]);
        if (existing.rows[0] === undefined) return notFound();
        throw new ApiError(409, 'Only a planned Vault movement can be cancelled');
      }
      return Response.json({ id, status: 'cancelled' });
    });
  });
}
