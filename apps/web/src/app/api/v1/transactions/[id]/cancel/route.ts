import { z } from 'zod';

import { transactionListQuerySchema } from '@in-cash-out/contracts/transaction';

import { ApiError, invalidRequest, notFound, requireHouseholdRole, withApiUser } from '../../../../../../server/resources';
import { withIdempotency } from '../../../../../../server/idempotency';
import { lockTransactionPeriod, requireCompetencesOpen } from '../../../../../../server/competence-guard';
import { transactionDto, transactionSource } from '../../route';

const idSchema = z.string().uuid();
const householdQuery = transactionListQuerySchema.pick({ householdId: true });

export async function POST(request: Request, context: { params: Promise<{ id: string }> }): Promise<Response> {
  return withApiUser(request, async (client, user) => {
    const { id } = await context.params;
    const household = householdQuery.safeParse(Object.fromEntries(new URL(request.url).searchParams));
    if (!idSchema.safeParse(id).success || !household.success) return invalidRequest();
    await requireHouseholdRole(client, household.data.householdId, false);
    return withIdempotency(client, request, {
      actorId: user.userId,
      householdId: household.data.householdId,
      operation: `cancel_transaction:${id}`,
      payload: { id },
    }, async () => {
      const source = await client.query<{ readonly source: string }>(
        `SELECT ${transactionSource} FROM transactions WHERE id = $1 AND household_id = $2 AND deleted_at IS NULL`,
        [id, household.data.householdId],
      );
      if (source.rows[0] === undefined) return notFound();
      if (source.rows[0].source !== 'manual') throw new ApiError(409, 'Generated transactions cannot be cancelled from the Transactions dashboard');
      const locked = await lockTransactionPeriod(client, household.data.householdId, id);
      if (locked === undefined) return notFound();
      await requireCompetencesOpen(client, household.data.householdId, [locked.competence]);
      const result = await client.query<Record<string, unknown>>(
        `UPDATE transactions SET status = 'cancelled', updated_at = clock_timestamp()
         WHERE id = $1 AND household_id = $2 AND deleted_at IS NULL
         RETURNING id, type, description, amount_cents, accounting_period, due_date, settled_at,
           status, responsible_party, account_id, category_id, payment_method, note, created_at, updated_at`,
        [id, household.data.householdId],
      );
      const row = result.rows[0];
      return row === undefined ? notFound() : Response.json(transactionDto(row));
    });
  });
}
