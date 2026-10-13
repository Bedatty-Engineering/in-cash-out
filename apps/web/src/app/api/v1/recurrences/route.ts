import { recurrenceRuleCreateSchema, recurrenceRuleListQuerySchema } from '@in-cash-out/contracts/recurrence';
import { getMonthlyDueDateInCurrentMonth } from '@in-cash-out/domain/recurrence';

import { invalidRequest, readJson, requireHouseholdRole, withApiUser } from '../../../../server/resources';
import { requireCompetencesOpen } from '../../../../server/competence-guard';
import { withIdempotency } from '../../../../server/idempotency';

const columns = `id, household_id, description, transaction_type, amount_cents, responsible_party,
  amount_mode, account_id, category_id, interval_unit, interval_count, start_date, due_day, end_date, status, created_at, updated_at`;

function dateOnly(value: unknown): string | null {
  if (value === null || value === undefined) return null;
  return value instanceof Date ? value.toISOString().slice(0, 10) : String(value).slice(0, 10);
}

export function recurrenceDto(row: Record<string, unknown>) {
  const editableOccurrences = row['editable_occurrences'];
  return {
    id: row['id'],
    householdId: row['household_id'],
    description: row['description'],
    transactionType: row['transaction_type'],
    amountCents: Number(row['amount_cents']),
    amountMode: row['amount_mode'] ?? (Number(row['amount_cents']) === 0 ? 'average' : 'fixed'),
    responsibleParty: row['responsible_party'],
    accountId: row['account_id'],
    categoryId: row['category_id'],
    intervalUnit: row['interval_unit'],
    intervalCount: row['interval_count'],
    dueDay: Number(row['due_day'] ?? String(dateOnly(row['start_date']) ?? '').slice(-2)),
    startDate: dateOnly(row['start_date']),
    endDate: dateOnly(row['end_date']),
    status: row['status'],
    editableOccurrences: Array.isArray(editableOccurrences) ? editableOccurrences as readonly {
      readonly id: string; readonly dueDate: string; readonly status: 'planned' | 'pending'; readonly accountingPeriod: string;
      readonly description: string; readonly amountCents: number; readonly responsibleParty: 'he' | 'she' | 'shared';
    }[] : [],
    createdAt: row['created_at'],
    updatedAt: row['updated_at'],
  };
}

export async function GET(request: Request): Promise<Response> {
  return withApiUser(request, async (client) => {
    const input = recurrenceRuleListQuerySchema.safeParse(Object.fromEntries(new URL(request.url).searchParams));
    if (!input.success) return invalidRequest();
    await requireHouseholdRole(client, input.data.householdId, false);
    const result = await client.query<Record<string, unknown>>(
      `SELECT ${columns}, COALESCE((
         SELECT jsonb_agg(jsonb_build_object('id', occurrence.id, 'dueDate', occurrence.occurrence_date,
           'status', transaction_row.status, 'accountingPeriod', to_char(transaction_row.accounting_period, 'YYYY-MM'),
           'description', transaction_row.description, 'amountCents', transaction_row.amount_cents,
           'responsibleParty', transaction_row.responsible_party)
           ORDER BY occurrence.occurrence_date)
         FROM recurrence_occurrences occurrence
         JOIN transactions transaction_row ON transaction_row.household_id = occurrence.household_id
           AND transaction_row.id = occurrence.transaction_id
         WHERE occurrence.household_id = recurrence_rules.household_id
           AND occurrence.rule_id = recurrence_rules.id
           AND transaction_row.status IN ('planned', 'pending')
           AND transaction_row.deleted_at IS NULL
       ), '[]'::jsonb) AS editable_occurrences
       FROM recurrence_rules
       WHERE household_id = $1 AND deleted_at IS NULL AND ($2::text IS NULL OR status = $2)
       ORDER BY created_at DESC, id ASC LIMIT $3 OFFSET $4`,
      [input.data.householdId, input.data.status ?? null, input.data.limit, input.data.offset],
    );
    return Response.json(result.rows.map(recurrenceDto));
  });
}

export async function POST(request: Request): Promise<Response> {
  return withApiUser(request, async (client, user) => {
    const input = recurrenceRuleCreateSchema.safeParse(await readJson(request));
    if (!input.success) return invalidRequest();
    await requireHouseholdRole(client, input.data.householdId, false);
    return withIdempotency(client, request, {
      actorId: user.userId,
      householdId: input.data.householdId,
      operation: 'create_recurrence_rule',
      payload: input.data,
    }, async () => {
      const dueDay = input.data.dueDay ?? Number(input.data.startDate?.slice(-2));
      const startDate = input.data.startDate ?? getMonthlyDueDateInCurrentMonth(dueDay, localDate());
      await requireCompetencesOpen(client, input.data.householdId, [startDate.slice(0, 7)]);
      const estimate = input.data.amountMode === 'average'
        ? await client.query<{ readonly amount_cents: string | number }>(
          'SELECT public.average_recent_paid_expense($1, $2, $3) AS amount_cents',
          [input.data.householdId, input.data.description, input.data.responsibleParty],
        )
        : undefined;
      const amountCents = estimate?.rows[0] === undefined ? input.data.amountCents : Number(estimate.rows[0].amount_cents);
      const result = await client.query<Record<string, unknown>>(
        `INSERT INTO recurrence_rules
         (household_id, description, transaction_type, amount_cents, amount_mode, responsible_party,
           account_id, category_id, interval_unit, interval_count, start_date, due_day, end_date)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11::date, $12, $13::date)
         RETURNING ${columns}`,
        [input.data.householdId, input.data.description, input.data.transactionType,
          amountCents, input.data.amountMode, input.data.responsibleParty, input.data.accountId ?? null,
          input.data.categoryId ?? null, input.data.intervalUnit, input.data.intervalCount,
          startDate, dueDay, input.data.endDate],
      );
      return Response.json(recurrenceDto(result.rows[0] ?? {}), { status: 201 });
    });
  });
}

function localDate(): string {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Sao_Paulo', year: 'numeric', month: '2-digit', day: '2-digit',
  }).formatToParts(new Date());
  const value = (type: 'year' | 'month' | 'day') => parts.find((part) => part.type === type)?.value;
  const year = value('year');
  const month = value('month');
  const day = value('day');
  if (year === undefined || month === undefined || day === undefined) throw new Error('Unable to determine local date');
  return `${year}-${month}-${day}`;
}
