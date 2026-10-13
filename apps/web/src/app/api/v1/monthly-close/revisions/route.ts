import { monthlyCloseRevisionListResponseSchema } from '@in-cash-out/contracts/monthly-close';

import { monthlyClosePreviewQuerySchema } from '@in-cash-out/contracts/monthly-close';
import { invalidRequest, requireHouseholdRole, withApiUser } from '../../../../../server/resources';

export async function GET(request: Request): Promise<Response> {
  return withApiUser(request, async (client) => {
    const parameters = new URL(request.url).searchParams;
    if ([...parameters.keys()].some((key) => parameters.getAll(key).length !== 1)) return invalidRequest();
    const input = monthlyClosePreviewQuerySchema.safeParse(Object.fromEntries(parameters));
    if (!input.success) return invalidRequest();
    const { householdId, competence } = input.data;
    await requireHouseholdRole(client, householdId, false);
    const result = await client.query(
      `SELECT close_revision.id, close_revision.household_id,
         to_char(close_revision.competence, 'YYYY-MM') AS competence,
         close_revision.revision, close_revision.closed_by, close_revision.closed_at,
         close_revision.snapshot,
         reopen_event.reopened_at, reopen_event.reason AS reopen_reason,
         reopen_event.actor_user_id AS reopened_by
       FROM monthly_close_revisions AS close_revision
       LEFT JOIN monthly_close_reopen_events AS reopen_event
         ON reopen_event.household_id = close_revision.household_id
        AND reopen_event.revision_id = close_revision.id
       WHERE close_revision.household_id = $1 AND close_revision.competence = ($2 || '-01')::date
       ORDER BY close_revision.revision DESC`, [householdId, competence],
    );
    return Response.json(monthlyCloseRevisionListResponseSchema.parse(result.rows.map((row) => ({
      id: row['id'], householdId: row['household_id'], competence: row['competence'], revision: row['revision'],
      closedBy: row['closed_by'], closedAt: (row['closed_at'] as Date).toISOString(),
      reopenedAt: row['reopened_at'] === null ? null : (row['reopened_at'] as Date).toISOString(),
      reopenReason: row['reopen_reason'], reopenedBy: row['reopened_by'], snapshot: row['snapshot'],
    }))));
  });
}
