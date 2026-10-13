import { z } from 'zod';
import { recurrenceRuleListQuerySchema, recurrenceRuleUpdateSchema } from '@in-cash-out/contracts/recurrence';
import { generateRecurrenceDates } from '@in-cash-out/domain/recurrence';

import { invalidRequest, notFound, readJson, requireHouseholdRole, withApiUser } from '../../../../../server/resources';
import { withIdempotency } from '../../../../../server/idempotency';
import { requireCompetencesOpen } from '../../../../../server/competence-guard';
import { recurrenceDto } from '../route';

const idSchema = z.string().uuid();
const householdQuery = recurrenceRuleListQuerySchema.pick({ householdId: true });
const columns = `id, household_id, description, transaction_type, amount_cents, responsible_party,
  amount_mode, account_id, category_id, interval_unit, interval_count, start_date, due_day, end_date, status, created_at, updated_at`;

function dateOnly(value: unknown): string | undefined {
  if (value === null || value === undefined) return undefined;
  return value instanceof Date ? value.toISOString().slice(0, 10) : String(value).slice(0, 10);
}

function localDate(): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo' }).format(new Date());
}

function addOneYearClamped(date: string): string {
  const [year = 0, month = 1, day = 1] = date.split('-').map(Number);
  const nextYear = year + 1;
  const lastDay = new Date(Date.UTC(nextYear, month, 0)).getUTCDate();
  return `${nextYear}-${String(month).padStart(2, '0')}-${String(Math.min(day, lastDay)).padStart(2, '0')}`;
}

function subtractOneDay(date: string): string {
  const value = new Date(`${date}T00:00:00.000Z`);
  value.setUTCDate(value.getUTCDate() - 1);
  return value.toISOString().slice(0, 10);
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
      operation: `delete_recurrence:${id}`,
      payload: {},
    }, async () => {
      const result = await client.query(
        `UPDATE recurrence_rules SET deleted_at = clock_timestamp(), updated_at = clock_timestamp()
         WHERE id = $1 AND household_id = $2 AND deleted_at IS NULL`,
        [id, household.data.householdId],
      );
      return result.rowCount === 0 ? notFound() : new Response(null, { status: 204 });
    });
  });
}

export async function PATCH(request: Request, context: { params: Promise<{ id: string }> }): Promise<Response> {
  return withApiUser(request, async (client, user) => {
    const { id } = await context.params;
    const household = householdQuery.safeParse(Object.fromEntries(new URL(request.url).searchParams));
    const input = recurrenceRuleUpdateSchema.safeParse(await readJson(request));
    if (!idSchema.safeParse(id).success || !household.success || !input.success) return invalidRequest();
    await requireHouseholdRole(client, household.data.householdId, false);
    const existingResult = await client.query<Record<string, unknown>>(
      `SELECT ${columns} FROM recurrence_rules WHERE id = $1 AND household_id = $2 AND deleted_at IS NULL FOR UPDATE`,
      [id, household.data.householdId],
    );
    const existing = existingResult.rows[0];
    if (existing === undefined) return notFound();
    const today = localDate();
    const changes = input.data;
    if (changes.editScope === 'occurrence') {
      const occurrenceId = changes.occurrenceId;
      if (occurrenceId === undefined) return invalidRequest();
      return withIdempotency(client, request, {
        actorId: user.userId, householdId: household.data.householdId,
        operation: `update_recurrence_occurrence:${id}`, payload: changes,
      }, async () => {
        const target = await client.query<{ readonly occurrence_date: Date; readonly description: string;
          readonly transaction_type: string; readonly amount_cents: string | number; readonly responsible_party: string;
          readonly account_id: string | null; readonly category_id: string | null; readonly accounting_period: Date }>(
          `SELECT occurrence.occurrence_date, transaction_row.description, transaction_row.type AS transaction_type,
             transaction_row.amount_cents, transaction_row.responsible_party, transaction_row.account_id,
             transaction_row.category_id, transaction_row.accounting_period
           FROM recurrence_occurrences occurrence
           JOIN transactions transaction_row ON transaction_row.household_id = occurrence.household_id
             AND transaction_row.id = occurrence.transaction_id
           WHERE occurrence.household_id = $1 AND occurrence.rule_id = $2 AND occurrence.id = $3
             AND occurrence.occurrence_date >= $4::date
             AND transaction_row.status IN ('planned', 'pending') AND transaction_row.deleted_at IS NULL
           FOR UPDATE OF occurrence, transaction_row`,
          [household.data.householdId, id, occurrenceId, today],
        );
        const occurrence = target.rows[0];
        if (occurrence === undefined) {
          return Response.json({ title: 'This occurrence is no longer eligible for editing' }, { status: 409 });
        }
        const occurrenceDate = dateOnly(occurrence.occurrence_date)!;
        if (occurrenceDate === today && changes.confirmOccurrenceOnEditDate !== true) {
          return Response.json({ title: 'Confirm the occurrence due today before editing it' }, { status: 409 });
        }
        await requireCompetencesOpen(client, household.data.householdId, [
          dateOnly(occurrence.accounting_period)!.slice(0, 7),
          changes.accountingPeriod ?? dateOnly(occurrence.accounting_period)!.slice(0, 7),
        ]);
        const updated = await client.query(
          `UPDATE transactions SET description = $1, type = $2, amount_cents = $3,
             responsible_party = $4, account_id = $5, category_id = $6,
             accounting_period = COALESCE($7::date, accounting_period), updated_at = clock_timestamp()
           WHERE household_id = $8 AND id = (
             SELECT transaction_id FROM recurrence_occurrences
             WHERE household_id = $8 AND rule_id = $9 AND id = $10
           ) AND status IN ('planned', 'pending') AND deleted_at IS NULL`,
          [changes.description ?? occurrence.description,
            changes.transactionType ?? occurrence.transaction_type,
            changes.amountCents ?? Number(occurrence.amount_cents),
            changes.responsibleParty ?? occurrence.responsible_party,
            changes.accountId === undefined ? occurrence.account_id : changes.accountId,
            changes.categoryId === undefined ? occurrence.category_id : changes.categoryId,
            changes.accountingPeriod === undefined ? null : `${changes.accountingPeriod}-01`,
            household.data.householdId, id, occurrenceId],
        );
        if (updated.rowCount !== 1) {
          return Response.json({ title: 'This occurrence is no longer eligible for editing' }, { status: 409 });
        }
        await client.query(
          `UPDATE recurrence_occurrences SET individually_edited_at = clock_timestamp(), updated_at = clock_timestamp()
           WHERE household_id = $1 AND rule_id = $2 AND id = $3`,
          [household.data.householdId, id, occurrenceId],
        );
        return Response.json({ id: occurrenceId, dueDate: occurrenceDate, individuallyEdited: true });
      });
    }

    let effectiveStartDate: string | undefined;
    if (changes.occurrenceId !== undefined) {
      const selected = await client.query<{ readonly occurrence_date: Date }>(
        `SELECT occurrence.occurrence_date FROM recurrence_occurrences occurrence
         JOIN transactions transaction_row ON transaction_row.household_id = occurrence.household_id
           AND transaction_row.id = occurrence.transaction_id
         WHERE occurrence.household_id = $1 AND occurrence.rule_id = $2 AND occurrence.id = $3
           AND occurrence.individually_edited_at IS NULL AND occurrence.occurrence_date >= $4::date
           AND transaction_row.status IN ('planned', 'pending') AND transaction_row.deleted_at IS NULL
         FOR UPDATE OF occurrence, transaction_row`,
        [household.data.householdId, id, changes.occurrenceId, today],
      );
      const target = selected.rows[0];
      if (target === undefined) {
        return Response.json({ title: 'This occurrence is no longer eligible for series editing' }, { status: 409 });
      }
      effectiveStartDate = dateOnly(target.occurrence_date);
    } else {
      const sameDayOccurrence = await client.query(
        `SELECT occurrence.id FROM recurrence_occurrences occurrence
         JOIN transactions transaction_row ON transaction_row.household_id = occurrence.household_id
           AND transaction_row.id = occurrence.transaction_id
         WHERE occurrence.household_id = $1 AND occurrence.rule_id = $2
           AND occurrence.occurrence_date = $3 AND transaction_row.status IN ('planned', 'pending')
           AND occurrence.individually_edited_at IS NULL LIMIT 1`,
        [household.data.householdId, id, today],
      );
      if (sameDayOccurrence.rowCount && changes.confirmOccurrenceOnEditDate !== true) {
        return Response.json({ title: 'Confirm the occurrence due today before editing this rule' }, { status: 409 });
      }
    }

    const next = {
      description: changes.description ?? String(existing['description']),
      transactionType: changes.transactionType ?? String(existing['transaction_type']),
      amountCents: changes.amountCents ?? Number(existing['amount_cents']),
      amountMode: changes.amountMode ?? String(existing['amount_mode'] ?? (Number(existing['amount_cents']) === 0 ? 'average' : 'fixed')),
      responsibleParty: changes.responsibleParty ?? String(existing['responsible_party']),
      accountId: changes.accountId === undefined ? existing['account_id'] as string | null : changes.accountId,
      categoryId: changes.categoryId === undefined ? existing['category_id'] as string | null : changes.categoryId,
      intervalUnit: changes.intervalUnit ?? String(existing['interval_unit']) as 'day' | 'week' | 'month' | 'year',
      intervalCount: changes.intervalCount ?? Number(existing['interval_count']),
      startDate: effectiveStartDate ?? changes.startDate ?? dateOnly(existing['start_date'])!,
      dueDay: changes.dueDay ?? (changes.startDate === undefined
        ? Number(existing['due_day'] ?? String(dateOnly(existing['start_date']) ?? '').slice(-2))
        : Number(changes.startDate.slice(-2))),
      endDate: changes.endDate === undefined ? dateOnly(existing['end_date']) : changes.endDate ?? undefined,
      status: changes.status ?? String(existing['status']),
    };
    const schedule = generateRecurrenceDates(
      { frequency: 'custom', startDate: next.startDate, dueDay: next.dueDay,
        ...(typeof next.endDate === 'string' ? { endDate: next.endDate } : {}),
        interval: { unit: next.intervalUnit, every: next.intervalCount } },
      effectiveStartDate ?? today,
      subtractOneDay(addOneYearClamped(today)),
    );
    const compatibleDates = new Set(schedule);
    const previousRuleSnapshot = JSON.stringify({
      description: existing['description'], transactionType: existing['transaction_type'],
      amountCents: Number(existing['amount_cents']), amountMode: existing['amount_mode'], responsibleParty: existing['responsible_party'],
      accountId: existing['account_id'], categoryId: existing['category_id'],
      intervalUnit: existing['interval_unit'], intervalCount: existing['interval_count'],
      dueDay: existing['due_day'],
      startDate: dateOnly(existing['start_date']), endDate: dateOnly(existing['end_date']) ?? null,
    });

    return withIdempotency(client, request, {
      actorId: user.userId, householdId: household.data.householdId,
      operation: `update_recurrence_rule:${id}`, payload: changes,
    }, async () => {
      const averageAmount = next.amountMode === 'average'
        ? await client.query<{ readonly amount_cents: string | number }>(
          'SELECT public.average_recent_paid_expense($1, $2, $3) AS amount_cents',
          [household.data.householdId, next.description, next.responsibleParty],
        )
        : undefined;
      const nextAmountCents = averageAmount?.rows[0] === undefined
        ? next.amountCents
        : Number(averageAmount.rows[0].amount_cents);
      const future = await client.query<Record<string, unknown>>(
        `SELECT occurrence.id, occurrence.occurrence_date, transaction_row.id AS transaction_id,
           transaction_row.status, transaction_row.accounting_period
         FROM recurrence_occurrences occurrence
         JOIN transactions transaction_row ON transaction_row.household_id = occurrence.household_id
           AND transaction_row.id = occurrence.transaction_id
         WHERE occurrence.household_id = $1 AND occurrence.rule_id = $2
           AND occurrence.occurrence_date ${effectiveStartDate === undefined && changes.confirmOccurrenceOnEditDate !== true ? '>' : '>='} $3
           AND occurrence.individually_edited_at IS NULL
           AND transaction_row.status IN ('planned', 'pending') AND transaction_row.deleted_at IS NULL
         ORDER BY occurrence.occurrence_date, occurrence.id
         FOR UPDATE OF occurrence, transaction_row`,
        [household.data.householdId, id, effectiveStartDate ?? today],
      );
      await requireCompetencesOpen(client, household.data.householdId, future.rows.map((occurrence) =>
        dateOnly(occurrence['accounting_period'])!.slice(0, 7)));
      let keptVariableForecast = false;
      for (const occurrence of future.rows) {
        const occurrenceDate = dateOnly(occurrence['occurrence_date']) ?? '';
        const isExtraVariableForecast = next.amountMode === 'average' && keptVariableForecast;
        if (!compatibleDates.has(occurrenceDate) || isExtraVariableForecast) {
          await client.query(
            `UPDATE transactions SET status = 'cancelled', updated_at = clock_timestamp()
             WHERE household_id = $1 AND id = $2 AND status IN ('planned', 'pending')`,
            [household.data.householdId, occurrence['transaction_id']],
          );
          await client.query(
            `UPDATE recurrence_occurrences SET cancellation_reason_code = 'superseded_by_recurrence_change',
               cancelled_by_user_id = $1, cancelled_at = clock_timestamp(), previous_rule_snapshot = $2::jsonb,
               updated_at = clock_timestamp() WHERE household_id = $3 AND id = $4`,
            [user.userId, previousRuleSnapshot, household.data.householdId, occurrence['id']],
          );
        } else {
          if (next.amountMode === 'average') keptVariableForecast = true;
          await client.query(
            `UPDATE transactions SET description = $1, type = $2, amount_cents = $3,
               responsible_party = $4, account_id = $5, category_id = $6, updated_at = clock_timestamp()
             WHERE household_id = $7 AND id = $8 AND status IN ('planned', 'pending')`,
            [next.description, next.transactionType, nextAmountCents, next.responsibleParty,
              next.accountId, next.categoryId, household.data.householdId, occurrence['transaction_id']],
          );
        }
      }

      const updated = await client.query<Record<string, unknown>>(
        `UPDATE recurrence_rules SET description = $1, transaction_type = $2, amount_cents = $3,
           amount_mode = $4, responsible_party = $5, account_id = $6, category_id = $7, interval_unit = $8,
           interval_count = $9, start_date = $10::date, due_day = $11, end_date = $12::date, status = $13,
           updated_at = clock_timestamp() WHERE id = $14 AND household_id = $15 AND deleted_at IS NULL
         RETURNING ${columns}`,
        [next.description, next.transactionType, nextAmountCents, next.amountMode, next.responsibleParty,
          next.accountId, next.categoryId, next.intervalUnit, next.intervalCount,
          next.startDate, next.dueDay, next.endDate ?? null, next.status, id, household.data.householdId],
      );
      return Response.json(recurrenceDto(updated.rows[0] ?? {}));
    });
  });
}
