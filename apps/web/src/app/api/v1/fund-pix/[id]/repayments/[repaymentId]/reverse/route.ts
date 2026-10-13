import { z } from 'zod';

import { fundPixRepaymentReverseSchema } from '@in-cash-out/contracts/fund-pix';
import { ApiError, invalidRequest, notFound, readJson, requireHouseholdRole, withApiUser } from '../../../../../../../../server/resources';
import { withIdempotency } from '../../../../../../../../server/idempotency';

const idSchema = z.string().uuid();

export async function POST(request: Request, context: { params: Promise<{ id: string; repaymentId: string }> }): Promise<Response> {
  return withApiUser(request, async (client, user) => {
    const { id, repaymentId } = await context.params;
    const input = fundPixRepaymentReverseSchema.safeParse(await readJson(request));
    if (!idSchema.safeParse(id).success || !idSchema.safeParse(repaymentId).success || !input.success || request.headers.get('idempotency-key') === null) return invalidRequest();
    await requireHouseholdRole(client, input.data.householdId, false);
    return withIdempotency(client, request, {
      actorId: user.userId, householdId: input.data.householdId,
      operation: `reverse_fund_pix_repayment:${id}:${repaymentId}`, payload: input.data,
    }, async () => {
      const advance = await client.query<{ readonly id: string }>(
        'SELECT id FROM fund_pix_advances WHERE household_id = $1 AND id = $2 FOR UPDATE', [input.data.householdId, id],
      );
      if (advance.rows[0] === undefined) return notFound();
      const result = await client.query<{ readonly id: string; readonly amount_cents: string }>(
        `UPDATE fund_pix_repayments SET status = 'reversed', reversed_at = clock_timestamp(), reversal_reason = $4, updated_at = clock_timestamp()
         WHERE household_id = $1 AND advance_id = $2 AND id = $3 AND status = 'paid'
         RETURNING id, amount_cents::text`,
        [input.data.householdId, id, repaymentId, input.data.reason],
      );
      const repayment = result.rows[0];
      if (repayment === undefined) {
        const existing = await client.query<{ readonly id: string }>(
          'SELECT id FROM fund_pix_repayments WHERE household_id = $1 AND advance_id = $2 AND id = $3',
          [input.data.householdId, id, repaymentId],
        );
        if (existing.rows[0] === undefined) return notFound();
        throw new ApiError(409, 'Only a received loan repayment can be reversed');
      }
      const state = await client.query<{ readonly status: string; readonly principal_cents: string; readonly outstanding_cents: string }>(
        `SELECT advance.status, advance.principal_cents::text,
           (advance.principal_cents - COALESCE(sum(repayment.amount_cents) FILTER (WHERE repayment.status = 'paid'), 0))::text AS outstanding_cents
         FROM fund_pix_advances advance LEFT JOIN fund_pix_repayments repayment
           ON repayment.household_id = advance.household_id AND repayment.advance_id = advance.id
         WHERE advance.household_id = $1 AND advance.id = $2 GROUP BY advance.id`,
        [input.data.householdId, id],
      );
      return Response.json({
        id: repayment.id, status: 'reversed', reversalReason: input.data.reason,
        accountImpactCents: 0, receivableStatus: state.rows[0]?.status ?? 'open',
        outstandingCents: Number(state.rows[0]?.outstanding_cents ?? '0'),
      });
    });
  });
}
