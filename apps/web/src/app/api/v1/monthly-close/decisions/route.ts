import type { PoolClient } from 'pg';

import { monthlyCloseDecisionInputSchema, monthlyCloseDecisionResponseSchema,
  type MonthlyCloseDecisionInput } from '@in-cash-out/contracts/monthly-close';

import { withIdempotency } from '../../../../../server/idempotency';
import { ApiError, invalidRequest, notFound, readJson, requireHouseholdRole, withApiUser } from '../../../../../server/resources';

interface SourceRow {
  readonly id: string;
  readonly status: string;
  readonly type: string;
  readonly competence: string;
}

async function carryOver(client: PoolClient, input: MonthlyCloseDecisionInput,
  originalStatus: 'planned' | 'pending', actorId: string): Promise<Response> {
  const child = await client.query<{ readonly id: string }>(
    `INSERT INTO transactions (household_id, type, description, amount_cents, accounting_period,
       due_date, settled_at, status, responsible_party, account_id, category_id, payment_method, note)
     SELECT household_id, type, description, amount_cents, (accounting_period + INTERVAL '1 month')::date,
       due_date, NULL, $3, responsible_party, account_id, category_id, payment_method, note
     FROM transactions WHERE household_id = $1 AND id = $2 RETURNING id`,
    [input.householdId, input.transactionId, originalStatus],
  );
  const childId = child.rows[0]!.id;
  await client.query(
    `UPDATE transactions SET status = 'carried_over', updated_at = clock_timestamp()
     WHERE household_id = $1 AND id = $2`, [input.householdId, input.transactionId],
  );
  const link = await client.query<{ readonly id: string; readonly destination_competence: string }>(
    `INSERT INTO transaction_carryovers (household_id, source_transaction_id, child_transaction_id,
       destination_competence, original_status, original_due_date, amount_cents,
       recurrence_occurrence_id, installment_occurrence_id, actor_user_id)
     SELECT source.household_id, source.id, $3, (source.accounting_period + INTERVAL '1 month')::date,
       $4, source.due_date, source.amount_cents, recurrence.id, installment.id, $5
     FROM transactions AS source
     LEFT JOIN recurrence_occurrences AS recurrence
       ON recurrence.household_id = source.household_id AND recurrence.transaction_id = source.id
     LEFT JOIN installment_occurrences AS installment
       ON installment.household_id = source.household_id AND installment.transaction_id = source.id
     WHERE source.household_id = $1 AND source.id = $2
     RETURNING id, to_char(destination_competence, 'YYYY-MM') AS destination_competence`,
    [input.householdId, input.transactionId, childId, originalStatus, actorId],
  );
  const carried = link.rows[0]!;
  return Response.json(monthlyCloseDecisionResponseSchema.parse({
    transactionId: input.transactionId, status: 'carried_over',
    carryover: { id: carried.id, childTransactionId: childId,
      destinationCompetence: carried.destination_competence, originalStatus },
  }));
}

async function decide(client: PoolClient, input: MonthlyCloseDecisionInput, actorId: string): Promise<Response> {
  const source = await client.query<SourceRow>(
    `SELECT id, status, type, to_char(accounting_period, 'YYYY-MM') AS competence
     FROM transactions WHERE household_id = $1 AND id = $2 AND deleted_at IS NULL FOR UPDATE`,
    [input.householdId, input.transactionId],
  );
  const row = source.rows[0];
  if (row === undefined) return notFound();
  if (row.type !== 'income' && row.type !== 'expense') throw new ApiError(409, 'Only ordinary items can be resolved for close');
  if (row.competence !== input.competence) throw new ApiError(409, 'Transaction competence differs from the close period');
  if (row.status === 'carried_over' && input.action === 'carry_over') {
    const prior = await client.query<{ readonly id: string; readonly child_transaction_id: string;
      readonly original_status: string; readonly destination_competence: string }>(
      `SELECT id, child_transaction_id, original_status,
         to_char(destination_competence, 'YYYY-MM') AS destination_competence
       FROM transaction_carryovers WHERE household_id = $1 AND source_transaction_id = $2`,
      [input.householdId, input.transactionId],
    );
    const link = prior.rows[0];
    if (link === undefined) throw new ApiError(409, 'Carried item has no carryover link');
    return Response.json(monthlyCloseDecisionResponseSchema.parse({ transactionId: input.transactionId,
      status: 'carried_over', carryover: { id: link.id, childTransactionId: link.child_transaction_id,
        destinationCompetence: link.destination_competence, originalStatus: link.original_status } }));
  }
  if (row.status !== 'planned' && row.status !== 'pending') throw new ApiError(409, 'Item has already been resolved');
  if (input.action === 'carry_over') return carryOver(client, input, row.status, actorId);
  if (input.action === 'confirm' && row.status !== 'planned') throw new ApiError(409, 'Only planned items can be confirmed');
  if (input.action === 'pay' && row.status !== 'pending') throw new ApiError(409, 'Only pending items can be paid');
  const status = input.action === 'confirm' ? 'pending' : input.action === 'pay' ? 'paid' : 'cancelled';
  await client.query(
    `UPDATE transactions SET status = $3, settled_at = $4::timestamptz, updated_at = clock_timestamp()
     WHERE household_id = $1 AND id = $2`,
    [input.householdId, input.transactionId, status, input.action === 'pay' ? input.settledAt : null],
  );
  if (input.action === 'confirm' || input.action === 'pay') {
    await client.query(
      `UPDATE recurrence_occurrences SET individually_edited_at = COALESCE(individually_edited_at, clock_timestamp()),
         updated_at = clock_timestamp() WHERE household_id = $1 AND transaction_id = $2`,
      [input.householdId, input.transactionId],
    );
  }
  return Response.json(monthlyCloseDecisionResponseSchema.parse({ transactionId: input.transactionId,
    status, carryover: null }));
}

export async function POST(request: Request): Promise<Response> {
  return withApiUser(request, async (client, user) => {
    const input = monthlyCloseDecisionInputSchema.safeParse(await readJson(request));
    if (!input.success) return invalidRequest();
    await requireHouseholdRole(client, input.data.householdId, false);
    return withIdempotency(client, request, { actorId: user.userId, householdId: input.data.householdId,
      operation: `monthly_close_decision:${input.data.transactionId}`, payload: input.data },
    () => decide(client, input.data, user.userId));
  });
}
