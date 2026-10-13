import { z } from 'zod';

import { settledAtSchema, transactionListQuerySchema } from '@in-cash-out/contracts/transaction';

import { ApiError, invalidRequest, notFound, readJson, requireHouseholdRole, withApiUser } from '../../../../../../server/resources';
import { withIdempotency } from '../../../../../../server/idempotency';
import { lockTransactionPeriod, requireCompetencesOpen } from '../../../../../../server/competence-guard';
import { transactionDto } from '../../route';

const idSchema = z.string().uuid();
const inputSchema = z.object({ settledAt: settledAtSchema, accountId: idSchema.optional() }).strict();
const householdQuery = transactionListQuerySchema.pick({ householdId: true });

export async function POST(request: Request, context: { params: Promise<{ id: string }> }): Promise<Response> {
  return withApiUser(request, async (client, user) => {
    const { id } = await context.params;
    const household = householdQuery.safeParse(Object.fromEntries(new URL(request.url).searchParams));
    const input = inputSchema.safeParse(await readJson(request));
    if (!idSchema.safeParse(id).success || !household.success || !input.success) return invalidRequest();
    await requireHouseholdRole(client, household.data.householdId, false);
    return withIdempotency(client, request, {
      actorId: user.userId,
      householdId: household.data.householdId,
      operation: `settle_transaction:${id}`,
      payload: input.data,
    }, async () => {
      const locked = await lockTransactionPeriod(client, household.data.householdId, id);
      if (locked === undefined) return notFound();
      if (locked.status !== 'pending') throw new ApiError(409, 'Only pending transactions can be settled');
      await requireCompetencesOpen(client, household.data.householdId, [locked.competence]);
      const result = await client.query<Record<string, unknown>>(
        `UPDATE transactions SET status = 'paid', settled_at = $1::timestamptz,
           account_id = COALESCE($4::uuid, account_id), updated_at = clock_timestamp()
         WHERE id = $2 AND household_id = $3 AND status = 'pending' AND deleted_at IS NULL
         RETURNING id, type, description, amount_cents, accounting_period, due_date, settled_at,
           status, responsible_party, account_id, category_id, payment_method, note, created_at, updated_at`,
        [input.data.settledAt, id, household.data.householdId, input.data.accountId ?? null],
      );
      const row = result.rows[0];
      if (row === undefined) {
        const existing = await client.query<{ readonly id: string }>(
          'SELECT id FROM transactions WHERE id = $1 AND household_id = $2 AND deleted_at IS NULL',
          [id, household.data.householdId],
        );
        if (existing.rows[0] === undefined) return notFound();
        throw new ApiError(409, 'Only pending transactions can be settled');
      }
      await client.query(
        `UPDATE recurrence_occurrences
         SET individually_edited_at = COALESCE(individually_edited_at, clock_timestamp()),
             updated_at = clock_timestamp()
         WHERE household_id = $1 AND transaction_id = $2`,
        [household.data.householdId, id],
      );
      return Response.json(transactionDto(row));
    });
  });
}
