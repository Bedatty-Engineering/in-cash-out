import { z } from 'zod';

import { fundPixAdvanceUpdateSchema } from '@in-cash-out/contracts/fund-pix';
import { requireCompetencesOpen } from '../../../../../server/competence-guard';
import { ApiError, invalidRequest, notFound, readJson, requireHouseholdRole, withApiUser } from '../../../../../server/resources';
import { withIdempotency } from '../../../../../server/idempotency';

const idSchema = z.string().uuid();

export async function PATCH(request: Request, context: { params: Promise<{ id: string }> }): Promise<Response> {
  return withApiUser(request, async (client, user) => {
    const { id } = await context.params;
    const input = fundPixAdvanceUpdateSchema.safeParse(await readJson(request));
    if (!idSchema.safeParse(id).success || !input.success || request.headers.get('idempotency-key') === null) return invalidRequest();
    await requireHouseholdRole(client, input.data.householdId, false);
    return withIdempotency(client, request, {
      actorId: user.userId, householdId: input.data.householdId,
      operation: `update_fund_pix_advance:${id}`, payload: input.data,
    }, async () => {
      const locked = await client.query<{
        readonly status: string; readonly advance_date: string; readonly due_date: string | null;
        readonly principal_cents: string; readonly source_account_id: string;
      }>(
        `SELECT status, advance_date::text, due_date::text, principal_cents::text, source_account_id
         FROM fund_pix_advances WHERE household_id = $1 AND id = $2 FOR UPDATE`,
        [input.data.householdId, id],
      );
      const current = locked.rows[0];
      if (current === undefined) return notFound();
      if (current.status === 'cancelled') throw new ApiError(409, 'Cancelled loan advances cannot be edited');

      const repayments = await client.query<{ readonly paid_cents: string }>(
        `SELECT COALESCE(sum(amount_cents), 0)::text AS paid_cents
         FROM fund_pix_repayments WHERE household_id = $1 AND advance_id = $2 AND status = 'paid'`,
        [input.data.householdId, id],
      );
      const paidCents = BigInt(repayments.rows[0]?.paid_cents ?? '0');
      if (BigInt(input.data.principalCents) < paidCents) {
        throw new ApiError(409, 'Principal cannot be lower than repayments already received');
      }

      const account = await client.query<{ readonly id: string }>(
        `SELECT account.id FROM accounts account
         WHERE account.household_id = $1 AND account.id = $2 AND account.active = true
           AND account.deleted_at IS NULL AND account.balance_class = 'asset'`,
        [input.data.householdId, input.data.sourceAccountId],
      );
      if (account.rows[0] === undefined) {
        throw new ApiError(400, 'Choose an active asset account');
      }

      await requireCompetencesOpen(client, input.data.householdId, [current.advance_date.slice(0, 7), input.data.advanceDate.slice(0, 7)]);
      const status = paidCents === BigInt(input.data.principalCents) ? 'repaid' : paidCents > 0n ? 'partially_repaid' : 'open';
      await client.query("SELECT set_config('app.fund_pix_terms_edit', 'on', true)");
      await client.query(
        `UPDATE fund_pix_advances SET description = $3, counterparty_name = $4, principal_cents = $5,
           advance_date = $6::date, due_date = $7::date, source_account_id = $8, status = $9,
           updated_at = clock_timestamp()
         WHERE household_id = $1 AND id = $2`,
        [input.data.householdId, id, input.data.description, input.data.counterpartyName, input.data.principalCents,
          input.data.advanceDate, input.data.dueDate, input.data.sourceAccountId, status],
      );
      return Response.json({ id, status, principalCents: input.data.principalCents });
    });
  });
}
