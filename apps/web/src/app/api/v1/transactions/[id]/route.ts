import { z } from 'zod';

import { transactionListQuerySchema, transactionUpdateSchema } from '@in-cash-out/contracts/transaction';

import { ApiError, invalidRequest, notFound, readJson, requireHouseholdRole, withApiUser } from '../../../../../server/resources';
import { withIdempotency } from '../../../../../server/idempotency';
import { lockTransactionPeriod, requireCompetencesOpen } from '../../../../../server/competence-guard';
import { transactionDto, transactionSource } from '../route';

const idSchema = z.string().uuid();
const householdQuery = transactionListQuerySchema.pick({ householdId: true });
const columns = `id, type, description, amount_cents, accounting_period, due_date, settled_at,
  status, responsible_party, account_id, category_id, payment_method, note, created_at, updated_at`;

export async function PATCH(request: Request, context: { params: Promise<{ id: string }> }): Promise<Response> {
  return withApiUser(request, async (client, user) => {
    const { id } = await context.params;
    const household = householdQuery.safeParse(Object.fromEntries(new URL(request.url).searchParams));
    const raw = await readJson(request);
    const input = transactionUpdateSchema.safeParse(raw);
    if (!idSchema.safeParse(id).success || !household.success || !input.success) return invalidRequest();
    await requireHouseholdRole(client, household.data.householdId, false);
    const existing = await client.query<Record<string, unknown>>(
      `SELECT ${columns}, ${transactionSource} FROM transactions WHERE id = $1 AND household_id = $2 AND deleted_at IS NULL`,
      [id, household.data.householdId],
    );
    if (existing.rows[0] === undefined) return notFound();
    const current = existing.rows[0];
    const changes = input.data;
    const source = String(current['source'] ?? 'manual');
    if (source !== 'manual') {
      if (Object.keys(changes).length !== 1 || changes.amountCents === undefined || !['pending', 'planned'].includes(String(current['status']))) {
        throw new ApiError(409, 'Generated transactions can only have their amount edited while pending or planned');
      }
    }
    const nextStatus = changes.status ?? String(current['status']);
    const nextSettlement = changes.settledAt === undefined ? current['settled_at'] : changes.settledAt;
    if (nextStatus === 'paid' && nextSettlement === null) return invalidRequest();
    const nextType = changes.type ?? String(current['type']);
    const nextPaymentMethod = changes.paymentMethod === undefined ? current['payment_method'] : changes.paymentMethod;
    if (nextType === 'transfer' && nextPaymentMethod !== 'pix') return invalidRequest();

    return withIdempotency(client, request, {
      actorId: user.userId,
      householdId: household.data.householdId,
      operation: `update_transaction:${id}`,
      payload: changes,
    }, async () => {
      const locked = await lockTransactionPeriod(client, household.data.householdId, id);
      if (locked === undefined) return notFound();
      await requireCompetencesOpen(client, household.data.householdId, [locked.competence, changes.competence ?? locked.competence]);
      const result = await client.query<Record<string, unknown>>(
        `UPDATE transactions SET
          description = COALESCE($1, description), type = COALESCE($2, type),
          amount_cents = COALESCE($3, amount_cents),
          accounting_period = CASE WHEN $4 THEN ($5 || '-01')::date ELSE accounting_period END,
          due_date = CASE WHEN $6 THEN $7::date ELSE due_date END,
          status = COALESCE($8, status),
          settled_at = CASE WHEN $9 THEN $10::timestamptz ELSE settled_at END,
          responsible_party = COALESCE($11, responsible_party),
          account_id = CASE WHEN $12 THEN $13::uuid ELSE account_id END,
          category_id = CASE WHEN $14 THEN $15::uuid ELSE category_id END,
          payment_method = CASE WHEN $16 THEN $17::text ELSE payment_method END,
          note = CASE WHEN $18 THEN $19::text ELSE note END,
          updated_at = clock_timestamp()
         WHERE id = $20 AND household_id = $21 AND deleted_at IS NULL
         RETURNING ${columns}`,
        [changes.description ?? null, changes.type ?? null, changes.amountCents ?? null,
          changes.competence !== undefined, changes.competence ?? null,
          changes.dueDate !== undefined, changes.dueDate ?? null, changes.status ?? null,
          changes.settledAt !== undefined, changes.settledAt ?? null,
          changes.responsibleParty ?? null, changes.accountId !== undefined, changes.accountId ?? null,
          changes.categoryId !== undefined, changes.categoryId ?? null, changes.paymentMethod !== undefined,
          changes.paymentMethod ?? null, changes.note !== undefined, changes.note ?? null,
          id, household.data.householdId],
      );
      const row = result.rows[0];
      if (row !== undefined) {
        await client.query(
          `UPDATE recurrence_occurrences
           SET individually_edited_at = COALESCE(individually_edited_at, clock_timestamp()),
               updated_at = clock_timestamp()
           WHERE household_id = $1 AND transaction_id = $2`,
          [household.data.householdId, id],
        );
        await client.query(
          `UPDATE installment_occurrences
           SET individually_edited_at = COALESCE(individually_edited_at, clock_timestamp()),
               updated_at = clock_timestamp()
           WHERE household_id = $1 AND transaction_id = $2`,
          [household.data.householdId, id],
        );
      }
      return row === undefined ? notFound() : Response.json(transactionDto({ ...row, source }));
    });
  });
}

export async function DELETE(request: Request, context: { params: Promise<{ id: string }> }): Promise<Response> {
  return withApiUser(request, async (client, user) => {
    const { id } = await context.params;
    const household = householdQuery.safeParse(Object.fromEntries(new URL(request.url).searchParams));
    if (!idSchema.safeParse(id).success || !household.success) return invalidRequest();
    await requireHouseholdRole(client, household.data.householdId, false);
    return withIdempotency(client, request, {
      actorId: user.userId,
      householdId: household.data.householdId,
      operation: `delete_transaction:${id}`,
      payload: { id },
    }, async () => {
      const source = await client.query<{ readonly source: string }>(
        `SELECT ${transactionSource} FROM transactions WHERE id = $1 AND household_id = $2 AND deleted_at IS NULL`,
        [id, household.data.householdId],
      );
      if (source.rows[0] === undefined) return notFound();
      if (source.rows[0].source !== 'manual') throw new ApiError(409, 'Generated transactions cannot be removed from the Transactions dashboard');
      const locked = await lockTransactionPeriod(client, household.data.householdId, id);
      if (locked === undefined) return notFound();
      await requireCompetencesOpen(client, household.data.householdId, [locked.competence]);
      const result = await client.query(
        `UPDATE transactions SET deleted_at = clock_timestamp(), updated_at = clock_timestamp()
         WHERE id = $1 AND household_id = $2 AND deleted_at IS NULL`,
        [id, household.data.householdId],
      );
      return result.rowCount === 0 ? notFound() : new Response(null, { status: 204 });
    });
  });
}
