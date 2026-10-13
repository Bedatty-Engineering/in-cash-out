import { z } from 'zod';

import { vaultAuditQuerySchema } from '@in-cash-out/contracts/vault';
import { invalidRequest, requireHouseholdRole, withApiUser } from '../../../../../../../server/resources';

const idSchema = z.string().uuid();

export async function GET(request: Request, context: { params: Promise<{ id: string }> }): Promise<Response> {
  return withApiUser(request, async (client) => {
    const { id } = await context.params;
    const query = vaultAuditQuerySchema.safeParse(Object.fromEntries(new URL(request.url).searchParams));
    if (!idSchema.safeParse(id).success || !query.success) return invalidRequest();
    await requireHouseholdRole(client, query.data.householdId, false);
    const result = await client.query<Record<string, unknown>>(
      `SELECT id, action, actor_user_id, previous_state, subsequent_state, created_at
       FROM audit_events WHERE household_id = $1 AND entity_type = 'vault_movements' AND entity_id = $2
         AND ($3::timestamptz IS NULL OR (created_at, id) < ($3::timestamptz, $4::uuid))
       ORDER BY created_at DESC, id DESC LIMIT $5`,
      [query.data.householdId, id, query.data.cursorCreatedAt ?? null, query.data.cursorId ?? null, query.data.limit + 1],
    );
    const hasMore = result.rows.length > query.data.limit;
    const items = result.rows.slice(0, query.data.limit);
    const last = items.at(-1);
    return Response.json({ items, nextCursor: hasMore && last !== undefined ? { createdAt: last['created_at'], id: last['id'] } : null });
  });
}
