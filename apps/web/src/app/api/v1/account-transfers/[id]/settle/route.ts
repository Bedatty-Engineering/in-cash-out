import { z } from 'zod';

import { accountTransferSettleSchema } from '@in-cash-out/contracts/account-transfer';
import { accountTransferDto, type TransferRow } from '../../../../../../server/account-transfer-dto';
import { withIdempotency } from '../../../../../../server/idempotency';
import { ApiError, invalidRequest, notFound, readJson, requireHouseholdRole, withApiUser } from '../../../../../../server/resources';

const querySchema = z.object({ householdId: z.string().uuid() }).strict();

export async function POST(request: Request, context: { params: Promise<{ id: string }> }): Promise<Response> {
  return withApiUser(request, async (client, user) => {
    const { id } = await context.params;
    const query = querySchema.safeParse(Object.fromEntries(new URL(request.url).searchParams));
    const input = accountTransferSettleSchema.safeParse(await readJson(request));
    if (!z.string().uuid().safeParse(id).success || !query.success || !input.success || request.headers.get('idempotency-key') === null) return invalidRequest();
    const householdId = query.data.householdId;
    await requireHouseholdRole(client, householdId, false);
    return withIdempotency(client, request, {
      actorId: user.userId, householdId, operation: `settle_account_transfer:${id}`, payload: input.data,
    }, async () => {
      const result = await client.query<TransferRow>(
        `UPDATE account_transfers SET status = 'paid', effective_date = $3::date, source_account_id = $4,
           destination_account_id = $5, updated_at = clock_timestamp()
         WHERE household_id = $1 AND id = $2 AND status IN ('planned', 'pending') RETURNING *`,
        [householdId, id, input.data.effectiveDate, input.data.sourceAccountId, input.data.destinationAccountId],
      );
      if (result.rows[0]) return Response.json(accountTransferDto(result.rows[0]));
      const existing = await client.query('SELECT id FROM account_transfers WHERE household_id = $1 AND id = $2', [householdId, id]);
      if (!existing.rows[0]) return notFound();
      throw new ApiError(409, 'Only a planned or pending transfer can be settled');
    });
  });
}
