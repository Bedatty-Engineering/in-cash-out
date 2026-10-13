import { z } from 'zod';

import { accountTransferUpdateSchema } from '@in-cash-out/contracts/account-transfer';
import { accountTransferDto, type TransferRow } from '../../../../../server/account-transfer-dto';
import { withIdempotency } from '../../../../../server/idempotency';
import { requireCompetencesOpen } from '../../../../../server/competence-guard';
import { ApiError, invalidRequest, notFound, readJson, requireHouseholdRole, withApiUser } from '../../../../../server/resources';

const idSchema = z.string().uuid();
const querySchema = z.object({ householdId: z.string().uuid() }).strict();

export async function PATCH(request: Request, context: { params: Promise<{ id: string }> }): Promise<Response> {
  return withApiUser(request, async (client, user) => {
    const { id } = await context.params;
    const query = querySchema.safeParse(Object.fromEntries(new URL(request.url).searchParams));
    const input = accountTransferUpdateSchema.safeParse(await readJson(request));
    if (!idSchema.safeParse(id).success || !query.success || !input.success || request.headers.get('idempotency-key') === null) return invalidRequest();
    const householdId = query.data.householdId;
    await requireHouseholdRole(client, householdId, false);
    return withIdempotency(client, request, {
      actorId: user.userId, householdId, operation: `update_account_transfer:${id}`, payload: input.data,
    }, async () => {
      const current = await client.query<{ readonly competence: string; readonly status: string }>(
        `SELECT to_char(competence, 'YYYY-MM') AS competence, status
         FROM account_transfers WHERE household_id = $1 AND id = $2 FOR UPDATE`, [householdId, id],
      );
      const transfer = current.rows[0];
      if (!transfer) return notFound();
      if (transfer.status === 'cancelled') throw new ApiError(409, 'Cancelled transfers cannot be edited');
      if (transfer.status === 'paid' && (!input.data.sourceAccountId || !input.data.destinationAccountId)) return invalidRequest();
      await requireCompetencesOpen(client, householdId, [transfer.competence, input.data.competence.slice(0, 7)]);
      const updated = await client.query<TransferRow>(
        `UPDATE account_transfers SET kind = $3, description = $4, amount_cents = $5,
           competence = $6::date, effective_date = $7::date, source_account_id = $8,
           destination_account_id = $9, updated_at = clock_timestamp()
         WHERE household_id = $1 AND id = $2 AND status <> 'cancelled' RETURNING *`,
        [householdId, id, input.data.kind, input.data.description, input.data.amountCents,
          input.data.competence, input.data.effectiveDate, input.data.sourceAccountId, input.data.destinationAccountId],
      );
      return updated.rows[0] ? Response.json(accountTransferDto(updated.rows[0])) : notFound();
    });
  });
}

export async function DELETE(request: Request, context: { params: Promise<{ id: string }> }): Promise<Response> {
  return withApiUser(request, async (client, user) => {
    const { id } = await context.params;
    const query = querySchema.safeParse(Object.fromEntries(new URL(request.url).searchParams));
    if (!idSchema.safeParse(id).success || !query.success || request.headers.get('idempotency-key') === null) return invalidRequest();
    const householdId = query.data.householdId;
    await requireHouseholdRole(client, householdId, false);
    return withIdempotency(client, request, {
      actorId: user.userId, householdId, operation: `delete_account_transfer:${id}`, payload: { id },
    }, async () => {
      try {
        const result = await client.query<{ readonly removed: boolean }>(
          'SELECT public.permanently_delete_account_transfer($1, $2) AS removed', [householdId, id],
        );
        if (result.rows[0]?.removed !== true) return notFound();
        return Response.json({ id, removed: true });
      } catch (error: unknown) {
        if (typeof error === 'object' && error !== null && 'code' in error && error.code === '23514') {
          throw new ApiError(409, 'The transfer is system-generated or affects a closed competence and cannot be deleted');
        }
        throw error;
      }
    });
  });
}
