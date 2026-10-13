import { z } from 'zod';

import { invalidRequest, notFound, requireHouseholdRole, withApiUser } from '../../../../../../server/resources';

function isCalendarDate(value: string): boolean {
  const parsed = new Date(`${value}T00:00:00.000Z`);
  return Number.isFinite(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
}

const querySchema = z.object({
  householdId: z.string().uuid(),
  limit: z.coerce.number().int().min(1).max(20).default(20),
  cursorDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine(isCalendarDate).optional(),
  cursorId: z.string().uuid().optional(),
}).strict().superRefine((value, context) => {
  if ((value.cursorDate === undefined) !== (value.cursorId === undefined)) {
    context.addIssue({ code: 'custom', message: 'Both cursor fields must be provided together' });
  }
});
const idSchema = z.string().uuid();

function dateOnly(value: unknown): string | null {
  if (value === null || value === undefined) return null;
  return value instanceof Date ? value.toISOString().slice(0, 10) : String(value).slice(0, 10);
}

export async function GET(request: Request, context: { params: Promise<{ id: string }> }): Promise<Response> {
  return withApiUser(request, async (client) => {
    const { id } = await context.params;
    const query = querySchema.safeParse(Object.fromEntries(new URL(request.url).searchParams));
    if (!idSchema.safeParse(id).success || !query.success) return invalidRequest();
    await requireHouseholdRole(client, query.data.householdId, false);

    const rule = await client.query(
      `SELECT id FROM recurrence_rules
       WHERE household_id = $1 AND id = $2 AND deleted_at IS NULL`,
      [query.data.householdId, id],
    );
    if (rule.rowCount !== 1) return notFound();

    const occurrenceResult = await client.query<Record<string, unknown>>(
      `SELECT occurrence.id, occurrence.occurrence_date, occurrence.individually_edited_at,
         occurrence.cancellation_reason_code, occurrence.cancelled_by_user_id, occurrence.cancelled_at,
         occurrence.previous_rule_snapshot, occurrence.created_at, occurrence.updated_at,
         transaction_row.id AS transaction_id, transaction_row.due_date, transaction_row.status,
         transaction_row.description, transaction_row.amount_cents, transaction_row.accounting_period,
         transaction_row.responsible_party,
         transaction_row.deleted_at IS NOT NULL AS is_deleted
       FROM recurrence_occurrences occurrence
       JOIN transactions transaction_row ON transaction_row.household_id = occurrence.household_id
         AND transaction_row.id = occurrence.transaction_id
       WHERE occurrence.household_id = $1 AND occurrence.rule_id = $2
         AND ($3::date IS NULL OR (occurrence.occurrence_date, occurrence.id) > ($3::date, $4::uuid))
       ORDER BY occurrence.occurrence_date ASC, occurrence.id ASC
       LIMIT $5`,
      [query.data.householdId, id, query.data.cursorDate ?? null, query.data.cursorId ?? null, query.data.limit + 1],
    );

    const hasMore = occurrenceResult.rows.length > query.data.limit;
    const pageRows = occurrenceResult.rows.slice(0, query.data.limit);
    const items = pageRows.map((row) => {
      const occurrenceId = String(row['id']);
      return {
        id: occurrenceId,
        occurrenceDate: dateOnly(row['occurrence_date']),
        dueDate: dateOnly(row['due_date']),
        status: row['status'],
        transactionDescription: row['description'],
        amountCents: Number(row['amount_cents']),
        responsibleParty: row['responsible_party'],
        accountingPeriod: dateOnly(row['accounting_period'])?.slice(0, 7) ?? null,
        individuallyEdited: row['individually_edited_at'] !== null,
        individuallyEditedAt: row['individually_edited_at'],
        cancellationReasonCode: row['cancellation_reason_code'],
        cancelledByUserId: row['cancelled_by_user_id'],
        cancelledAt: row['cancelled_at'],
        previousRuleSnapshot: row['previous_rule_snapshot'],
        isDeleted: row['is_deleted'],
        createdAt: row['created_at'],
        updatedAt: row['updated_at'],
      };
    });
    const lastRow = pageRows.at(-1);
    const nextCursor = hasMore && lastRow !== undefined
      ? { occurrenceDate: dateOnly(lastRow['occurrence_date']), id: String(lastRow['id']) }
      : null;
    return Response.json({ items, nextCursor });
  });
}
