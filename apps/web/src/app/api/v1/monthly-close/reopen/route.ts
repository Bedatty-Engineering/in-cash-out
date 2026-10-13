import { monthlyCloseReopenInputSchema, monthlyCloseReopenResponseSchema } from '@in-cash-out/contracts/monthly-close';
import type { PoolClient } from 'pg';

import { withMonthlyCloseTransaction } from '../../../../../server/monthly-close';
import { ApiError, invalidRequest, readJson, requireHouseholdRole, withApiUser } from '../../../../../server/resources';

interface LatestRevisionRow {
  readonly id: string;
  readonly revision: number;
  readonly reopened: boolean;
}

export async function POST(request: Request): Promise<Response> {
  return withApiUser(request, async (client, user) => {
    const input = monthlyCloseReopenInputSchema.safeParse(await readJson(request));
    if (!input.success) return invalidRequest();
    const { householdId, competence, reason } = input.data;
    return withMonthlyCloseTransaction(client, user.userId, householdId, competence, async () => {
      await requireHouseholdRole(client, householdId, true);
      const latest = await client.query<LatestRevisionRow>(
        `SELECT close_revision.id, close_revision.revision,
           reopen_event.id IS NOT NULL AS reopened
         FROM monthly_close_revisions AS close_revision
         LEFT JOIN monthly_close_reopen_events AS reopen_event
           ON reopen_event.household_id = close_revision.household_id
          AND reopen_event.revision_id = close_revision.id
         WHERE close_revision.household_id = $1 AND close_revision.competence = ($2 || '-01')::date
         ORDER BY close_revision.revision DESC LIMIT 1`, [householdId, competence],
      );
      const revision = latest.rows[0];
      if (revision === undefined || revision.reopened) throw new ApiError(409, 'Competence is not currently closed');
      const result = await client.query<{ readonly id: string; readonly reopened_at: Date }>(
        `INSERT INTO monthly_close_reopen_events (household_id, revision_id, reason, actor_user_id)
         VALUES ($1, $2, $3, $4) RETURNING id, reopened_at`,
        [householdId, revision.id, reason, user.userId],
      );
      return Response.json(monthlyCloseReopenResponseSchema.parse({
        id: result.rows[0]!.id, revisionId: revision.id, revision: revision.revision,
        reason, actorUserId: user.userId, reopenedAt: result.rows[0]!.reopened_at.toISOString(),
      }));
    });
  });
}
