import { z } from 'zod';

import { vaultMovementRemoveSchema } from '@in-cash-out/contracts/vault';
import { ApiError, invalidRequest, notFound, readJson, requireHouseholdRole, withApiUser } from '../../../../../../../server/resources';
import { withIdempotency } from '../../../../../../../server/idempotency';

export async function POST(request: Request, context: { params: Promise<{ id: string }> }): Promise<Response> {
  return withApiUser(request, async (client, user) => {
    const { id } = await context.params;
    const input = vaultMovementRemoveSchema.safeParse(await readJson(request));
    if (!z.string().uuid().safeParse(id).success || !input.success || request.headers.get('idempotency-key') === null) return invalidRequest();
    await requireHouseholdRole(client, input.data.householdId, false);
    return withIdempotency(client, request, {
      actorId: user.userId, householdId: input.data.householdId,
      operation: `remove_vault_movement:${id}`, payload: input.data,
    }, async () => {
      let removed = false;
      try {
        const result = await client.query<{ readonly removed: boolean }>(
          'SELECT public.permanently_delete_vault_movement($1, $2) AS removed',
          [input.data.householdId, id],
        );
        removed = result.rows[0]?.removed === true;
      } catch (error: unknown) {
        if (typeof error === 'object' && error !== null && 'code' in error && error.code === '23514') {
          throw new ApiError(409, 'Vault movement affects a closed competence and cannot be removed');
        }
        throw error;
      }
      if (!removed) return notFound();
      return Response.json({ id, removed: true });
    });
  });
}
