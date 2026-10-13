import { z } from 'zod';

import { invalidRequest, notFound, requireHouseholdRole, withApiUser } from '../../../../../../../../server/resources';

const querySchema = z.object({
  householdId: z.string().uuid(),
  limit: z.coerce.number().int().min(1).max(20).default(20),
  cursorCreatedAt: z.string().datetime({ offset: true }).optional(),
  cursorId: z.string().uuid().optional(),
}).strict().superRefine((value, context) => {
  if ((value.cursorCreatedAt === undefined) !== (value.cursorId === undefined)) {
    context.addIssue({ code: 'custom', message: 'Both cursor fields must be provided together' });
  }
});
const idSchema = z.string().uuid();

interface AuditEventRow {
  readonly id: string;
  readonly entity_type: string;
  readonly action: string;
  readonly actor_user_id: string | null;
  readonly created_at: Date | string;
  readonly cursor_created_at: string;
  readonly previous_state: Record<string, unknown> | null;
  readonly subsequent_state: Record<string, unknown> | null;
}

export async function GET(
  request: Request,
  context: { params: Promise<{ id: string; occurrenceId: string }> },
): Promise<Response> {
  return withApiUser(request, async (client) => {
    const { id, occurrenceId } = await context.params;
    const query = querySchema.safeParse(Object.fromEntries(new URL(request.url).searchParams));
    if (!idSchema.safeParse(id).success || !idSchema.safeParse(occurrenceId).success || !query.success) {
      return invalidRequest();
    }
    await requireHouseholdRole(client, query.data.householdId, false);

    const occurrence = await client.query<{ readonly transaction_id: string }>(
      `SELECT transaction_id FROM recurrence_occurrences
       WHERE household_id = $1 AND rule_id = $2 AND id = $3`,
      [query.data.householdId, id, occurrenceId],
    );
    const transactionId = occurrence.rows[0]?.transaction_id;
    if (transactionId === undefined) return notFound();

    const result = await client.query<AuditEventRow>(
      `WITH candidate_events AS (
         (SELECT id, entity_type, action, actor_user_id, created_at,
             to_char(created_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"') AS cursor_created_at,
             previous_state, subsequent_state
          FROM audit_events
          WHERE household_id = $1 AND entity_type = 'recurrence_occurrences' AND entity_id = $2
            AND ($4::timestamptz IS NULL OR (created_at, id) > ($4::timestamptz, $5::uuid))
          ORDER BY created_at ASC, id ASC LIMIT $6)
         UNION ALL
         (SELECT id, entity_type, action, actor_user_id, created_at,
             to_char(created_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"') AS cursor_created_at,
             previous_state, subsequent_state
          FROM audit_events
          WHERE household_id = $1 AND entity_type = 'transactions' AND entity_id = $3
            AND ($4::timestamptz IS NULL OR (created_at, id) > ($4::timestamptz, $5::uuid))
          ORDER BY created_at ASC, id ASC LIMIT $6)
       )
       SELECT * FROM candidate_events
       ORDER BY created_at ASC, id ASC
       LIMIT $6`,
      [query.data.householdId, occurrenceId, transactionId, query.data.cursorCreatedAt ?? null,
        query.data.cursorId ?? null, query.data.limit + 1],
    );
    const hasMore = result.rows.length > query.data.limit;
    const rows = result.rows.slice(0, query.data.limit);
    const items = rows.map((event) => ({
      id: event.id,
      entityType: event.entity_type,
      action: event.action,
      actorUserId: event.actor_user_id,
      createdAt: event.created_at,
      previousState: event.previous_state,
      subsequentState: event.subsequent_state,
    }));
    const last = rows.at(-1);
    return Response.json({
      items,
      nextCursor: hasMore && last !== undefined
        ? { createdAt: last.cursor_created_at, id: last.id }
        : null,
    });
  });
}
