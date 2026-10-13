import { z } from 'zod';

import { installmentOccurrenceUpdateSchema, installmentPlanHouseholdQuerySchema } from '@in-cash-out/contracts/installment-plan';
import { allocateRemainingInstallmentAmounts, generateInstallmentDueDates } from '@in-cash-out/domain/installment';

import { ApiError, invalidRequest, notFound, readJson, requireHouseholdRole, withApiUser } from '../../../../../../../server/resources';
import { withIdempotency } from '../../../../../../../server/idempotency';
import { requireCompetencesOpen } from '../../../../../../../server/competence-guard';

const idSchema = z.string().uuid();

interface InstallmentRow extends Record<string, unknown> {
  readonly occurrence_id: string;
  readonly installment_number: number;
  readonly individually_edited_at: Date | string | null;
  readonly transaction_id: string;
  readonly amount_cents: string | number;
  readonly due_date: Date | string | null;
  readonly accounting_period?: Date | string;
  readonly status: string;
  readonly deleted_at: Date | string | null;
}

function saoPauloToday(): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo' }).format(new Date());
}

function accountingCompetence(value: Date | string | undefined): string {
  if (value === undefined) throw new Error('Installment accounting competence is missing');
  return value instanceof Date ? value.toISOString().slice(0, 7) : value.slice(0, 7);
}

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string; occurrenceId: string }> },
): Promise<Response> {
  return withApiUser(request, async (client, user) => {
    const { id, occurrenceId } = await context.params;
    const query = installmentPlanHouseholdQuerySchema.safeParse(Object.fromEntries(new URL(request.url).searchParams));
    const input = installmentOccurrenceUpdateSchema.safeParse(await readJson(request));
    if (!idSchema.safeParse(id).success || !idSchema.safeParse(occurrenceId).success || !query.success || !input.success || request.headers.get('idempotency-key') === null) {
      return invalidRequest();
    }
    await requireHouseholdRole(client, query.data.householdId, false);
    return withIdempotency(client, request, {
      actorId: user.userId,
      householdId: query.data.householdId,
      operation: `update_installment:${id}:${occurrenceId}`,
      payload: input.data,
    }, async () => {
      const schedule = await client.query<InstallmentRow>(
        `SELECT plan.total_amount_cents, plan.installment_count, plan.status AS plan_status,
           occurrence.id AS occurrence_id, occurrence.installment_number, occurrence.individually_edited_at,
           transaction_row.id AS transaction_id, transaction_row.amount_cents, transaction_row.due_date,
           transaction_row.status, transaction_row.deleted_at, transaction_row.accounting_period
         FROM installment_plans plan
         JOIN installment_occurrences occurrence
           ON occurrence.household_id = plan.household_id AND occurrence.plan_id = plan.id
         JOIN transactions transaction_row
           ON transaction_row.household_id = occurrence.household_id AND transaction_row.id = occurrence.transaction_id
         WHERE plan.household_id = $1 AND plan.id = $2
         ORDER BY occurrence.installment_number
         FOR UPDATE OF plan, occurrence, transaction_row`,
        [query.data.householdId, id],
      );
      const rows = schedule.rows;
      const selected = rows.find((row) => row.occurrence_id === occurrenceId);
      const today = saoPauloToday();
      const isFutureUnpaid = (row: InstallmentRow) => {
        const dueDate = row.due_date instanceof Date ? row.due_date.toISOString().slice(0, 10) : String(row.due_date ?? '').slice(0, 10);
        return row.deleted_at === null && ['planned', 'pending'].includes(row.status) && dueDate > today;
      };
      const occurrence = selected !== undefined && isFutureUnpaid(selected) ? selected : undefined;
      if (occurrence === undefined) {
        const existing = await client.query<{ readonly id: string }>(
          `SELECT occurrence.id
           FROM installment_occurrences occurrence
           JOIN installment_plans plan
             ON plan.household_id = occurrence.household_id AND plan.id = occurrence.plan_id
           WHERE occurrence.household_id = $1 AND plan.id = $2 AND occurrence.id = $3`,
          [query.data.householdId, id, occurrenceId],
        );
        if (existing.rows[0] === undefined) return notFound();
        throw new ApiError(409, 'Only future unpaid installments in an active plan can be adjusted');
      }
      if (String(rows[0]?.['plan_status']) !== 'active') {
        throw new ApiError(409, 'Only installments in an active plan can be adjusted');
      }
      if (input.data.dueDate !== undefined && input.data.dueDate <= today) {
        throw new ApiError(400, 'Adjusted due dates must remain in the future');
      }

      const eligibleAfter = input.data.amountCents === undefined ? [] : rows.filter((row) =>
        row.installment_number > occurrence.installment_number &&
        row.individually_edited_at === null && isFutureUnpaid(row),
      );
      const cancelledAmount = rows.reduce((total, row) =>
        row.status === 'cancelled' ? total + Number(row.amount_cents) : total, 0);
      const activePlanTotal = Number(rows[0]?.['total_amount_cents']) - cancelledAmount;
      let updatedAmounts: number[] = [];
      if (input.data.amountCents !== undefined) {
        const preservedAmounts = rows.filter((row) =>
          row.occurrence_id !== occurrenceId &&
          row.status !== 'cancelled' &&
          !eligibleAfter.some((eligible) => eligible.occurrence_id === row.occurrence_id),
        ).map((row) => Number(row.amount_cents));
        try {
          updatedAmounts = allocateRemainingInstallmentAmounts(
            activePlanTotal,
            [...preservedAmounts, input.data.amountCents],
            eligibleAfter.length,
          );
        } catch {
          throw new ApiError(409, 'This amount cannot be allocated while preserving the plan total and protected installments');
        }
      }

      const scheduledDates = input.data.editScope === 'series' && input.data.dueDate !== undefined
        ? generateInstallmentDueDates(input.data.dueDate, Number(rows[0]?.['installment_count']) - occurrence.installment_number + 1)
        : [];
      const futureScheduleUpdates = input.data.editScope === 'series'
        ? rows.filter((row) => row.installment_number > occurrence.installment_number &&
          row.individually_edited_at === null && isFutureUnpaid(row))
        : [];
      const affectedCompetences = new Set<string>();
      affectedCompetences.add(accountingCompetence(occurrence.accounting_period));
      if (input.data.competence !== undefined) affectedCompetences.add(input.data.competence);
      if (input.data.dueDate !== undefined) affectedCompetences.add(input.data.dueDate.slice(0, 7));
      for (const futureOccurrence of futureScheduleUpdates) {
        affectedCompetences.add(accountingCompetence(futureOccurrence.accounting_period));
        const scheduleIndex = futureOccurrence.installment_number - occurrence.installment_number;
        const scheduledDate = scheduledDates[scheduleIndex];
        if (scheduledDate !== undefined) affectedCompetences.add(scheduledDate.slice(0, 7));
      }
      await requireCompetencesOpen(client, query.data.householdId, [...affectedCompetences]);
      const transactionResult = await client.query<Record<string, unknown>>(
        `UPDATE transactions SET
           due_date = CASE WHEN $1 THEN $2::date ELSE due_date END,
           accounting_period = CASE WHEN $3 THEN ($4 || '-01')::date ELSE accounting_period END,
           amount_cents = COALESCE($5, amount_cents),
           updated_at = clock_timestamp()
         WHERE id = $6 AND household_id = $7
         RETURNING id, description, amount_cents, accounting_period, due_date, settled_at, status,
           responsible_party, account_id, category_id, note, created_at, updated_at`,
        [input.data.dueDate !== undefined, input.data.dueDate ?? null,
          input.data.competence !== undefined, input.data.competence ?? null,
          input.data.amountCents ?? null, occurrence.transaction_id, query.data.householdId],
      );
      const transaction = transactionResult.rows[0];
      if (transaction === undefined) return notFound();
      for (const futureOccurrence of futureScheduleUpdates) {
        const dueDate = scheduledDates[futureOccurrence.installment_number - occurrence.installment_number];
        if (dueDate === undefined) continue;
        const amountIndex = eligibleAfter.findIndex((eligible) => eligible.occurrence_id === futureOccurrence.occurrence_id);
        const amountCents = amountIndex < 0 ? null : updatedAmounts[amountIndex] ?? null;
        await client.query(
          `UPDATE transactions SET due_date = $1::date,
             accounting_period = date_trunc('month', $1::date)::date,
             amount_cents = COALESCE($2, amount_cents), updated_at = clock_timestamp()
           WHERE id = $3 AND household_id = $4`,
          [dueDate, amountCents, futureOccurrence.transaction_id, query.data.householdId],
        );
      }
      await client.query(
        `UPDATE installment_occurrences
         SET individually_edited_at = COALESCE(individually_edited_at, clock_timestamp()),
             updated_at = clock_timestamp()
         WHERE household_id = $1 AND id = $2`,
        [query.data.householdId, occurrenceId],
      );
      return Response.json({
        id: occurrenceId,
        transactionId: transaction['id'],
        dueDate: transaction['due_date'] instanceof Date ? transaction['due_date'].toISOString().slice(0, 10) : transaction['due_date'],
        competence: transaction['accounting_period'] instanceof Date ? transaction['accounting_period'].toISOString().slice(0, 7) : String(transaction['accounting_period']).slice(0, 7),
        status: transaction['status'],
        amountCents: Number(transaction['amount_cents']),
        individuallyEdited: true,
        updatedAt: transaction['updated_at'],
        rebalancedInstallmentCount: updatedAmounts.length,
        rescheduledInstallmentCount: input.data.editScope === 'series' ? futureScheduleUpdates.length : 0,
      });
    });
  });
}
