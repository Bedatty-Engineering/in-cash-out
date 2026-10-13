import { z } from 'zod';

import { installmentPlanHouseholdQuerySchema, installmentPlanTotalUpdateSchema } from '@in-cash-out/contracts/installment-plan';
import { allocateRemainingInstallmentAmounts } from '@in-cash-out/domain/installment';

import { ApiError, invalidRequest, notFound, readJson, requireHouseholdRole, withApiUser } from '../../../../../server/resources';
import { withIdempotency } from '../../../../../server/idempotency';
import { requireCompetencesOpen } from '../../../../../server/competence-guard';

const idSchema = z.string().uuid();

interface InstallmentRow extends Record<string, unknown> {
  readonly id: string;
  readonly installment_number: number;
  readonly individually_edited_at: Date | string | null;
  readonly transaction_id: string;
  readonly amount_cents: string | number;
  readonly due_date: Date | string | null;
  readonly accounting_period?: Date | string;
  readonly status: string;
  readonly deleted_at: Date | string | null;
}

function dateOnly(value: unknown): string | null {
  if (value === null || value === undefined) return null;
  return value instanceof Date ? value.toISOString().slice(0, 10) : String(value).slice(0, 10);
}

export async function GET(request: Request, context: { params: Promise<{ id: string }> }): Promise<Response> {
  return withApiUser(request, async (client) => {
    const { id } = await context.params;
    const query = installmentPlanHouseholdQuerySchema.safeParse(Object.fromEntries(new URL(request.url).searchParams));
    if (!idSchema.safeParse(id).success || !query.success) return invalidRequest();
    await requireHouseholdRole(client, query.data.householdId, false);
    const result = await client.query<Record<string, unknown>>(
      `SELECT id, household_id, description, total_amount_cents, installment_count, purchase_date, first_due_date,
         responsible_party, account_id, category_id, note, status, created_at, updated_at
       FROM installment_plans WHERE id = $1 AND household_id = $2`,
      [id, query.data.householdId],
    );
    const plan = result.rows[0];
    if (plan === undefined) return notFound();
      const occurrenceResult = await client.query<Record<string, unknown>>(
      `SELECT occurrence.id, occurrence.installment_number, occurrence.individually_edited_at, transaction_row.id AS transaction_id,
         transaction_row.description, transaction_row.amount_cents, transaction_row.accounting_period,
         transaction_row.due_date, transaction_row.settled_at, transaction_row.status,
         transaction_row.responsible_party, transaction_row.account_id, transaction_row.category_id,
         transaction_row.note, transaction_row.created_at, transaction_row.updated_at
       FROM installment_occurrences occurrence
       JOIN transactions transaction_row
         ON transaction_row.household_id = occurrence.household_id
        AND transaction_row.id = occurrence.transaction_id
       WHERE occurrence.household_id = $1 AND occurrence.plan_id = $2
       ORDER BY occurrence.installment_number
       LIMIT 120`,
      [query.data.householdId, id],
    );
    return Response.json({
      id: plan['id'],
      householdId: plan['household_id'],
      description: plan['description'],
      totalAmountCents: Number(plan['total_amount_cents']),
      installmentCount: Number(plan['installment_count']),
      purchaseDate: dateOnly(plan['purchase_date']),
      firstDueDate: dateOnly(plan['first_due_date']),
      responsibleParty: plan['responsible_party'],
      accountId: plan['account_id'],
      categoryId: plan['category_id'],
      note: plan['note'],
      status: plan['status'],
      activeAmountCents: occurrenceResult.rows.reduce((total, row) =>
        row['status'] === 'cancelled' ? total : total + Number(row['amount_cents']), 0),
      createdAt: plan['created_at'],
      updatedAt: plan['updated_at'],
      installments: occurrenceResult.rows.map((row) => ({
        id: row['id'],
        transactionId: row['transaction_id'],
        installmentNumber: Number(row['installment_number']),
        individuallyEdited: row['individually_edited_at'] !== null,
        individuallyEditedAt: row['individually_edited_at'],
        description: row['description'],
        amountCents: Number(row['amount_cents']),
        accountingPeriod: dateOnly(row['accounting_period'])?.slice(0, 7),
        dueDate: dateOnly(row['due_date']),
        settledAt: row['settled_at'],
        status: row['status'],
        responsibleParty: row['responsible_party'],
        accountId: row['account_id'],
        categoryId: row['category_id'],
        note: row['note'],
        createdAt: row['created_at'],
        updatedAt: row['updated_at'],
      })),
    });
  });
}

export async function DELETE(request: Request, context: { params: Promise<{ id: string }> }): Promise<Response> {
  return withApiUser(request, async (client, user) => {
    const { id } = await context.params;
    const query = installmentPlanHouseholdQuerySchema.safeParse(Object.fromEntries(new URL(request.url).searchParams));
    if (!idSchema.safeParse(id).success || !query.success || request.headers.get('idempotency-key') === null) {
      return invalidRequest();
    }
    await requireHouseholdRole(client, query.data.householdId, false);
    return withIdempotency(client, request, {
      actorId: user.userId,
      householdId: query.data.householdId,
      operation: `permanently_delete_installment_plan:${id}`,
      payload: { id },
    }, async () => {
      let result;
      try {
        result = await client.query<{ readonly removed: boolean }>(
          'SELECT public.permanently_delete_installment_plan($1, $2) AS removed',
          [query.data.householdId, id],
        );
      } catch (error: unknown) {
        if (typeof error === 'object' && error !== null && 'code' in error && error.code === '23514') {
          throw new ApiError(409, 'This installment plan affects a closed competence or linked financial history. Resolve it before deleting.');
        }
        throw error;
      }
      if (result.rows[0]?.removed !== true) return notFound();
      return new Response(null, { status: 204 });
    });
  });
}

export async function PATCH(request: Request, context: { params: Promise<{ id: string }> }): Promise<Response> {
  return withApiUser(request, async (client, user) => {
    const { id } = await context.params;
    const query = installmentPlanHouseholdQuerySchema.safeParse(Object.fromEntries(new URL(request.url).searchParams));
    const input = installmentPlanTotalUpdateSchema.safeParse(await readJson(request));
    if (!idSchema.safeParse(id).success || !query.success || !input.success || request.headers.get('idempotency-key') === null) {
      return invalidRequest();
    }
    await requireHouseholdRole(client, query.data.householdId, false);
    return withIdempotency(client, request, {
      actorId: user.userId,
      householdId: query.data.householdId,
      operation: `update_installment_plan_total:${id}`,
      payload: input.data,
    }, async () => {
      const planResult = await client.query<Record<string, unknown>>(
        `SELECT id, household_id, total_amount_cents, installment_count, status
         FROM installment_plans WHERE id = $1 AND household_id = $2 FOR UPDATE`,
        [id, query.data.householdId],
      );
      const plan = planResult.rows[0];
      if (plan === undefined) return notFound();
      if (plan['status'] !== 'active') throw new ApiError(409, 'Only an active installment plan can be adjusted');
      const occurrenceResult = await client.query<InstallmentRow>(
        `SELECT occurrence.id, occurrence.installment_number, occurrence.individually_edited_at,
           transaction_row.id AS transaction_id, transaction_row.amount_cents, transaction_row.due_date,
           transaction_row.status, transaction_row.deleted_at, transaction_row.accounting_period
         FROM installment_occurrences occurrence
         JOIN transactions transaction_row
           ON transaction_row.household_id = occurrence.household_id
          AND transaction_row.id = occurrence.transaction_id
         WHERE occurrence.household_id = $1 AND occurrence.plan_id = $2
         ORDER BY occurrence.installment_number
         FOR UPDATE OF occurrence, transaction_row`,
        [query.data.householdId, id],
      );
      const eligible = occurrenceResult.rows.filter((row) => {
        return row.individually_edited_at === null && row.deleted_at === null &&
          ['planned', 'pending'].includes(row.status);
      });
      const preserved = occurrenceResult.rows.filter((row) =>
        row.status !== 'cancelled' && !eligible.some((candidate) => candidate.id === row.id),
      ).map((row) => Number(row.amount_cents));
      await requireCompetencesOpen(client, query.data.householdId, eligible.map((row) =>
        dateOnly(row.accounting_period)!.slice(0, 7)));
      let updatedAmounts: number[] = [];
      if (eligible.length > 0) {
        try {
          updatedAmounts = allocateRemainingInstallmentAmounts(input.data.totalAmountCents, preserved, eligible.length);
        } catch {
          throw new ApiError(409, 'The new total cannot preserve settled or individually adjusted installments and keep each eligible installment positive');
        }
      } else if (input.data.totalAmountCents !== preserved.reduce((sum, value) => sum + value, 0)) {
        throw new ApiError(409, 'No unpaid installments are eligible to receive the new total');
      }
      await client.query(
        `UPDATE installment_plans SET total_amount_cents = $1, updated_at = clock_timestamp()
         WHERE id = $2 AND household_id = $3`,
        [input.data.totalAmountCents, id, query.data.householdId],
      );
      if (eligible.length > 0) {
        await client.query(
          `UPDATE transactions AS transaction_row
           SET amount_cents = allocation.amount_cents::bigint, updated_at = clock_timestamp()
           FROM unnest($1::uuid[], $2::bigint[]) AS allocation(transaction_id, amount_cents)
           WHERE transaction_row.id = allocation.transaction_id AND transaction_row.household_id = $3`,
          [eligible.map((row) => row.transaction_id), updatedAmounts, query.data.householdId],
        );
      }
      return Response.json({
        id,
        totalAmountCents: input.data.totalAmountCents,
        installmentCount: Number(plan['installment_count']),
        rebalancedInstallmentCount: eligible.length,
        updatedAt: new Date().toISOString(),
      });
    });
  });
}
