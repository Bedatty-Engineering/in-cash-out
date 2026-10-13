import { z } from 'zod';

import { investmentMovementRemoveSchema } from '@in-cash-out/contracts/investment';
import { ApiError, invalidRequest, notFound, readJson, requireHouseholdRole, withApiUser } from '../../../../../../../server/resources';
import { withIdempotency } from '../../../../../../../server/idempotency';

export async function POST(request: Request, context: { params: Promise<{ id: string }> }): Promise<Response> {
  return withApiUser(request, async (client, user) => {
    const { id } = await context.params;
    const input = investmentMovementRemoveSchema.safeParse(await readJson(request));
    if (!z.string().uuid().safeParse(id).success || !input.success || request.headers.get('idempotency-key') === null) return invalidRequest();
    await requireHouseholdRole(client, input.data.householdId, false);
    return withIdempotency(client, request, {
      actorId: user.userId, householdId: input.data.householdId, operation: `remove_investment_movement:${id}`, payload: input.data,
    }, async () => {
      let removed = false;
      try {
        const result = await client.query<{ readonly removed: boolean }>(
          'SELECT public.permanently_delete_investment_movement($1, $2) AS removed',
          [input.data.householdId, id],
        );
        removed = result.rows[0]?.removed === true;
      } catch (error: unknown) {
        if (typeof error === 'object' && error !== null && 'code' in error && error.code === '23514') {
          throw new ApiError(409, 'Investment movement cannot be removed without invalidating a balance or changing a closed month');
        }
        throw error;
      }
      if (!removed) return notFound();
      return Response.json({ id, removed: true });
    });
  });
}
