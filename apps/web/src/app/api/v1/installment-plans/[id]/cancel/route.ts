import { z } from 'zod';

import { installmentPlanHouseholdQuerySchema } from '@in-cash-out/contracts/installment-plan';

import { ApiError, invalidRequest, notFound, requireHouseholdRole, withApiUser } from '../../../../../../server/resources';
import { withIdempotency } from '../../../../../../server/idempotency';
import { requireCompetencesOpen } from '../../../../../../server/competence-guard';

const idSchema = z.string().uuid();

function saoPauloToday(): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo' }).format(new Date());
}

export async function POST(request: Request, context: { params: Promise<{ id: string }> }): Promise<Response> {
  return withApiUser(request, async (client, user) => {
    const { id } = await context.params;
    const query = installmentPlanHouseholdQuerySchema.safeParse(Object.fromEntries(new URL(request.url).searchParams));
    if (!idSchema.safeParse(id).success || !query.success || request.headers.get('idempotency-key') === null) return invalidRequest();
    await requireHouseholdRole(client, query.data.householdId, false);
    return withIdempotency(client, request, {
      actorId: user.userId,
      householdId: query.data.householdId,
      operation: `cancel_installment_plan:${id}`,
      payload: { id },
    }, async () => {
      const today = saoPauloToday();
      const planResult = await client.query<Record<string, unknown>>(
        `SELECT id, household_id, total_amount_cents, installment_count, status
         FROM installment_plans WHERE id = $1 AND household_id = $2 FOR UPDATE`,
        [id, query.data.householdId],
      );
      const plan = planResult.rows[0];
      if (plan === undefined) return notFound();
      if (plan['status'] !== 'active') {
        throw new ApiError(409, 'Only an active installment plan can be cancelled');
      }
      const future = await client.query<{ readonly competence: string }>(
        `SELECT to_char(transaction_row.accounting_period, 'YYYY-MM') AS competence
         FROM installment_occurrences occurrence
         JOIN transactions transaction_row ON transaction_row.household_id = occurrence.household_id
           AND transaction_row.id = occurrence.transaction_id
         WHERE occurrence.household_id = $1 AND occurrence.plan_id = $2
           AND transaction_row.due_date > $3::date
           AND transaction_row.status IN ('planned', 'pending') AND transaction_row.deleted_at IS NULL
         ORDER BY transaction_row.accounting_period
         FOR UPDATE OF occurrence, transaction_row`, [query.data.householdId, id, today],
      );
      await requireCompetencesOpen(client, query.data.householdId, future.rows.map((row) =>
        row.competence));
      const cancelledPlan = await client.query<Record<string, unknown>>(
        `UPDATE installment_plans SET status = 'cancelled', updated_at = clock_timestamp()
         WHERE id = $1 AND household_id = $2 AND status = 'active'
         RETURNING id, household_id, total_amount_cents, installment_count, status, updated_at`,
        [id, query.data.householdId],
      );
      const cancelledPlanRow = cancelledPlan.rows[0];
      if (cancelledPlanRow === undefined) throw new ApiError(409, 'Only an active installment plan can be cancelled');
      const cancelled = await client.query(
        `UPDATE transactions transaction_row
         SET status = 'cancelled', updated_at = clock_timestamp()
         FROM installment_occurrences occurrence
         WHERE occurrence.household_id = $1 AND occurrence.plan_id = $2
           AND occurrence.household_id = transaction_row.household_id
           AND occurrence.transaction_id = transaction_row.id
           AND transaction_row.due_date > $3::date
           AND transaction_row.status IN ('planned', 'pending')
           AND transaction_row.deleted_at IS NULL`,
        [query.data.householdId, id, today],
      );
      return Response.json({
        id: cancelledPlanRow['id'],
        householdId: cancelledPlanRow['household_id'],
        totalAmountCents: Number(cancelledPlanRow['total_amount_cents']),
        installmentCount: Number(cancelledPlanRow['installment_count']),
        status: cancelledPlanRow['status'],
        cancelledFutureCount: cancelled.rowCount ?? 0,
        updatedAt: cancelledPlanRow['updated_at'],
      });
    });
  });
}
