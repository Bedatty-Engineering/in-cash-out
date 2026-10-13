import { z } from 'zod';

import { accountManualMovementReverseSchema } from '@in-cash-out/contracts/account';
import { requireCompetencesOpen } from '../../../../../../../../server/competence-guard';
import { withIdempotency } from '../../../../../../../../server/idempotency';
import { ApiError, invalidRequest, notFound, readJson, requireHouseholdRole, withApiUser } from '../../../../../../../../server/resources';

export async function POST(request: Request, context: { readonly params: Promise<{ readonly id: string; readonly movementId: string }> }): Promise<Response> {
  return withApiUser(request, async (client, user) => {
    const { id, movementId } = await context.params;
    const input = accountManualMovementReverseSchema.safeParse(await readJson(request));
    if (!z.string().uuid().safeParse(id).success || !z.string().uuid().safeParse(movementId).success ||
      !input.success || request.headers.get('idempotency-key') === null) return invalidRequest();
    await requireHouseholdRole(client, input.data.householdId, false);
    return withIdempotency(client, request, {
      actorId: user.userId, householdId: input.data.householdId,
      operation: `reverse_account_manual_movement:${movementId}`, payload: input.data,
    }, async () => {
      const movement = await client.query<{ readonly effective_date: string | Date }>(
        `SELECT effective_date FROM account_manual_movements
         WHERE household_id = $1 AND account_id = $2 AND id = $3 AND status = 'completed' FOR UPDATE`,
        [input.data.householdId, id, movementId],
      );
      const effectiveDate = movement.rows[0]?.effective_date;
      if (effectiveDate === undefined) {
        const existing = await client.query('SELECT id FROM account_manual_movements WHERE household_id = $1 AND account_id = $2 AND id = $3',
          [input.data.householdId, id, movementId]);
        if (!existing.rows[0]) return notFound();
        throw new ApiError(409, 'Only an active manual account movement can be reversed');
      }
      const date = effectiveDate instanceof Date ? effectiveDate.toISOString().slice(0, 10) : String(effectiveDate).slice(0, 10);
      await requireCompetencesOpen(client, input.data.householdId, [date.slice(0, 7)]);
      await client.query(
        `UPDATE account_manual_movements SET status = 'reversed', reversal_reason = $4, updated_at = clock_timestamp()
         WHERE household_id = $1 AND account_id = $2 AND id = $3`,
        [input.data.householdId, id, movementId, input.data.reason],
      );
      return Response.json({ id: movementId, status: 'reversed', reversalReason: input.data.reason });
    });
  });
}
