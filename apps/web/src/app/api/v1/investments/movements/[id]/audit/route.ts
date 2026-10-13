import { z } from 'zod';

import { invalidRequest, notFound, requireHouseholdRole, withApiUser } from '../../../../../../../server/resources';

const querySchema = z.object({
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
    const input = querySchema.safeParse(Object.fromEntries(new URL(request.url).searchParams));
    if (!z.string().uuid().safeParse(id).success || !input.success) return invalidRequest();
    const { householdId, limit, cursorCreatedAt, cursorId } = input.data;
    await requireHouseholdRole(client, householdId, false);
    const movement = await client.query('SELECT id FROM investment_movements WHERE household_id = $1 AND id = $2', [householdId, id]);
    if (movement.rows[0] === undefined) return notFound();
    const result = await client.query<Record<string, unknown>>(
      `SELECT id, action, actor_user_id, previous_state, subsequent_state, created_at,
         to_char(created_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"') AS cursor_created_at
       FROM audit_events WHERE household_id = $1 AND entity_type = 'investment_movements' AND entity_id = $2
         AND ($3::timestamptz IS NULL OR (created_at, id) < ($3::timestamptz, $4::uuid))
       ORDER BY created_at DESC, id DESC LIMIT $5`,
      [householdId, id, cursorCreatedAt ?? null, cursorId ?? null, limit + 1],
    );
    const hasMore = result.rows.length > limit;
    const items = result.rows.slice(0, limit);
    const last = items.at(-1);
    return Response.json({ items: items.map(({ cursor_created_at: _cursor, ...item }) => item),
      nextCursor: hasMore && last !== undefined ? { createdAt: last['cursor_created_at'], id: last['id'] } : null });
  });
}
