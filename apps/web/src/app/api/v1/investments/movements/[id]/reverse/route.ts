import { z } from 'zod';

import { investmentMovementReverseSchema } from '@in-cash-out/contracts/investment';
import { ApiError, invalidRequest, notFound, readJson, requireHouseholdRole, withApiUser } from '../../../../../../../server/resources';
import { withIdempotency } from '../../../../../../../server/idempotency';
import { investmentDate, validateInvestmentBalance } from '../../../../../../../server/investment-ledger';

export async function POST(request: Request, context: { params: Promise<{ id: string }> }): Promise<Response> {
  return withApiUser(request, async (client, user) => {
    const { id } = await context.params;
    const input = investmentMovementReverseSchema.safeParse(await readJson(request));
    if (!z.string().uuid().safeParse(id).success || !input.success || request.headers.get('idempotency-key') === null) return invalidRequest();
    await requireHouseholdRole(client, input.data.householdId, false);
    return withIdempotency(client, request, {
      actorId: user.userId, householdId: input.data.householdId, operation: `reverse_investment_movement:${id}`, payload: input.data,
    }, async () => {
      const result = await client.query<{ readonly movement_date: Date | string }>(
        `UPDATE investment_movements SET status = 'reversed', reversed_at = clock_timestamp(), reversal_reason = $3, updated_at = clock_timestamp()
         WHERE id = $1 AND household_id = $2 AND status = 'completed' RETURNING movement_date`,
        [id, input.data.householdId, input.data.reason],
      );
      if (result.rows[0] === undefined) {
        const existing = await client.query('SELECT id FROM investment_movements WHERE id = $1 AND household_id = $2', [id, input.data.householdId]);
        if (existing.rows[0] === undefined) return notFound();
        throw new ApiError(409, 'Only a completed investment movement can be reversed');
      }
      await validateInvestmentBalance(client, input.data.householdId, investmentDate(result.rows[0].movement_date));
      return Response.json({ id, status: 'reversed', reason: input.data.reason });
    });
  });
}
