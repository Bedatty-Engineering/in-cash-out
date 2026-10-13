import { z } from 'zod';

import { invalidRequest, notFound, requireHouseholdRole, withApiUser } from '../../../../../../server/resources';

const idSchema = z.string().uuid();
const auditQuerySchema = z.object({
  householdId: z.string().uuid(),
  limit: z.coerce.number().int().min(1).max(20).default(20),
  cursorCreatedAt: z.string().datetime({ offset: true }).optional(),
  cursorId: z.string().uuid().optional(),
}).strict().superRefine((value, context) => {
  if ((value.cursorCreatedAt === undefined) !== (value.cursorId === undefined)) {
    context.addIssue({ code: z.ZodIssueCode.custom, message: 'Both cursor fields must be provided together' });
  }
});

export async function GET(request: Request, context: { params: Promise<{ id: string }> }): Promise<Response> {
  return withApiUser(request, async (client) => {
    const { id } = await context.params;
    const query = auditQuerySchema.safeParse(Object.fromEntries(new URL(request.url).searchParams));
    if (!idSchema.safeParse(id).success || !query.success) return invalidRequest();
    await requireHouseholdRole(client, query.data.householdId, false);
    const transfer = await client.query<{ readonly id: string }>(
      'SELECT id FROM account_transfers WHERE household_id = $1 AND id = $2',
      [query.data.householdId, id],
    );
    if (transfer.rows[0] === undefined) return notFound();

    const result = await client.query<{
      readonly id: string;
      readonly action: string;
      readonly actor_user_id: string | null;
      readonly previous_state: Record<string, unknown> | null;
      readonly subsequent_state: Record<string, unknown> | null;
      readonly created_at: Date | string;
      readonly cursor_created_at: string;
    }>(
      `SELECT id, action, actor_user_id, previous_state, subsequent_state, created_at,
         to_char(created_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"') AS cursor_created_at
       FROM audit_events WHERE household_id = $1 AND entity_type = 'account_transfers' AND entity_id = $2
         AND ($3::timestamptz IS NULL OR (created_at, id) > ($3::timestamptz, $4::uuid))
       ORDER BY created_at ASC, id ASC LIMIT $5`,
      [query.data.householdId, id, query.data.cursorCreatedAt ?? null, query.data.cursorId ?? null, query.data.limit + 1],
    );
    const hasMore = result.rows.length > query.data.limit;
    const items = result.rows.slice(0, query.data.limit);
    const last = items.at(-1);
    return Response.json({
      items: items.map((event) => ({
        id: event.id,
        entityType: 'account_transfers',
        action: event.action,
        actorUserId: event.actor_user_id,
        createdAt: event.created_at,
        previousState: event.previous_state,
        subsequentState: event.subsequent_state,
      })),
      nextCursor: hasMore && last !== undefined ? { createdAt: last.cursor_created_at, id: last.id } : null,
    });
  });
}
