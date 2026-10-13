import { z } from 'zod';

import { installmentPlanListQuerySchema } from '@in-cash-out/contracts/installment-plan';

import { invalidRequest, notFound, requireHouseholdRole, withApiUser } from '../../../../../../server/resources';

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
  readonly installment_number: number | null;
}

export async function GET(request: Request, context: { params: Promise<{ id: string }> }): Promise<Response> {
  return withApiUser(request, async (client) => {
    const { id } = await context.params;
    const input = installmentPlanListQuerySchema.safeParse(Object.fromEntries(new URL(request.url).searchParams));
    if (!idSchema.safeParse(id).success || !input.success || input.data.limit > 20) return invalidRequest();
    await requireHouseholdRole(client, input.data.householdId, false);
    const plan = await client.query<{ readonly id: string }>(
      'SELECT id FROM installment_plans WHERE household_id = $1 AND id = $2',
      [input.data.householdId, id],
    );
    if (plan.rows[0] === undefined) return notFound();
    const result = await client.query<AuditEventRow>(
      `WITH entities AS (
         SELECT 'installment_plans'::text AS entity_type, $2::uuid AS entity_id, NULL::integer AS installment_number
         UNION ALL
         SELECT 'transactions'::text, occurrence.transaction_id, occurrence.installment_number
         FROM installment_occurrences occurrence
         WHERE occurrence.household_id = $1 AND occurrence.plan_id = $2
         UNION ALL
         SELECT 'installment_occurrences'::text, occurrence.id, occurrence.installment_number
         FROM installment_occurrences occurrence
         WHERE occurrence.household_id = $1 AND occurrence.plan_id = $2
       ), candidate_events AS (
         SELECT event.*, entities.installment_number
         FROM entities
         CROSS JOIN LATERAL (
           SELECT id, entity_type, action, actor_user_id, created_at,
             to_char(created_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"') AS cursor_created_at,
             previous_state, subsequent_state
           FROM audit_events
           WHERE household_id = $1 AND entity_type = entities.entity_type AND entity_id = entities.entity_id
             AND ($3::timestamptz IS NULL OR (created_at, id) > ($3::timestamptz, $4::uuid))
           ORDER BY created_at ASC, id ASC
           LIMIT $5
         ) event
       )
       SELECT * FROM candidate_events ORDER BY created_at ASC, id ASC LIMIT $5`,
      [input.data.householdId, id, input.data.cursorCreatedAt ?? null,
        input.data.cursorId ?? null, input.data.limit + 1],
    );
    const hasMore = result.rows.length > input.data.limit;
    const rows = result.rows.slice(0, input.data.limit);
    const last = rows.at(-1);
    return Response.json({
      items: rows.map((event) => ({
        id: event.id,
        entityType: event.entity_type,
        installmentNumber: event.installment_number,
        action: event.action,
        actorUserId: event.actor_user_id,
        createdAt: event.created_at,
        previousState: event.previous_state,
        subsequentState: event.subsequent_state,
      })),
      nextCursor: hasMore && last !== undefined
        ? { createdAt: last.cursor_created_at, id: last.id }
        : null,
    });
  });
}
