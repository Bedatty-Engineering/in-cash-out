import { z } from 'zod';

import { fundPixCancelSchema } from '@in-cash-out/contracts/fund-pix';
import { ApiError, invalidRequest, notFound, readJson, requireHouseholdRole, withApiUser } from '../../../../../../server/resources';
import { withIdempotency } from '../../../../../../server/idempotency';

const idSchema = z.string().uuid();

export async function POST(request: Request, context: { params: Promise<{ id: string }> }): Promise<Response> {
  return withApiUser(request, async (client, user) => {
    const { id } = await context.params;
    const input = fundPixCancelSchema.safeParse(await readJson(request));
    if (!idSchema.safeParse(id).success || !input.success || request.headers.get('idempotency-key') === null) return invalidRequest();
    await requireHouseholdRole(client, input.data.householdId, false);
    return withIdempotency(client, request, {
      actorId: user.userId, householdId: input.data.householdId,
      operation: `cancel_fund_pix_advance:${id}`, payload: input.data,
    }, async () => {
      const locked = await client.query<{ readonly id: string; readonly status: string }>(
        'SELECT id, status FROM fund_pix_advances WHERE household_id = $1 AND id = $2 FOR UPDATE', [input.data.householdId, id],
      );
      const advance = locked.rows[0];
      if (advance === undefined) return notFound();
      if (advance.status === 'cancelled') throw new ApiError(409, 'This loan advance is already cancelled');
      const repayments = await client.query<{ readonly id: string }>(
        "SELECT id FROM fund_pix_repayments WHERE household_id = $1 AND advance_id = $2 AND status = 'paid' LIMIT 1",
        [input.data.householdId, id],
      );
      if (repayments.rows.length > 0) throw new ApiError(409, 'Reverse received repayments before cancelling this loan advance');
      await client.query(
        `UPDATE fund_pix_advances SET status = 'cancelled', cancelled_at = clock_timestamp(), cancellation_reason = $3, updated_at = clock_timestamp()
         WHERE household_id = $1 AND id = $2`,
        [input.data.householdId, id, input.data.reason],
      );
      return Response.json({ id, status: 'cancelled', cancellationReason: input.data.reason, accountImpactCents: 0 });
    });
  });
}
