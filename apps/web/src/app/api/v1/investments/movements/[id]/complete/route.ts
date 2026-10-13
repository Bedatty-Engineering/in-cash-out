import { z } from 'zod';

import { investmentMovementCompleteSchema } from '@in-cash-out/contracts/investment';
import { ApiError, invalidRequest, notFound, readJson, requireHouseholdRole, withApiUser } from '../../../../../../../server/resources';
import { withIdempotency } from '../../../../../../../server/idempotency';
import { investmentDate, validateInvestmentBalance } from '../../../../../../../server/investment-ledger';

export async function POST(request: Request, context: { params: Promise<{ id: string }> }): Promise<Response> {
  return withApiUser(request, async (client, user) => {
    const { id } = await context.params;
    const input = investmentMovementCompleteSchema.safeParse(await readJson(request));
    if (!z.string().uuid().safeParse(id).success || !input.success || request.headers.get('idempotency-key') === null) return invalidRequest();
    await requireHouseholdRole(client, input.data.householdId, false);
    return withIdempotency(client, request, {
      actorId: user.userId, householdId: input.data.householdId, operation: `complete_investment_movement:${id}`, payload: input.data,
    }, async () => {
      const existing = await client.query<{ readonly kind: string; readonly source_account_id: string | null; readonly destination_account_id: string | null; readonly movement_date: Date | string }>(
        'SELECT kind, source_account_id, destination_account_id, movement_date FROM investment_movements WHERE id = $1 AND household_id = $2 AND status = $3 FOR UPDATE',
        [id, input.data.householdId, 'planned'],
      );
      const movement = existing.rows[0];
      if (movement === undefined) {
        const found = await client.query('SELECT id FROM investment_movements WHERE id = $1 AND household_id = $2', [id, input.data.householdId]);
        if (found.rows[0] === undefined) return notFound();
        throw new ApiError(409, 'Only planned investment movements can be completed');
      }
      const accountId = input.data.accountId ?? (movement.kind === 'contribution' ? movement.source_account_id : movement.destination_account_id);
      if (movement.kind !== 'valuation_adjustment' && accountId === null) throw new ApiError(400, 'Choose a financial account');
      const result = await client.query(
        `UPDATE investment_movements
         SET status = 'completed',
           source_account_id = CASE WHEN kind = 'contribution' THEN $3::uuid ELSE NULL END,
           destination_account_id = CASE WHEN kind = 'withdrawal' THEN $3::uuid ELSE NULL END,
           updated_at = clock_timestamp()
         WHERE id = $1 AND household_id = $2 AND status = 'planned' RETURNING id`,
        [id, input.data.householdId, accountId],
      );
      if (result.rows[0] === undefined) throw new ApiError(409, 'Investment movement changed before it could be completed');
      await validateInvestmentBalance(client, input.data.householdId, investmentDate(movement.movement_date));
      return Response.json({ id, status: 'completed' });
    });
  });
}
