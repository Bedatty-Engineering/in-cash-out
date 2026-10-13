import { monthlyClosePeriodInputSchema, monthlyCloseRevisionResponseSchema } from '@in-cash-out/contracts/monthly-close';
import type { PoolClient } from 'pg';

import { readMonthlyClosePreview } from '../preview/route';
import { withMonthlyCloseTransaction } from '../../../../../server/monthly-close';
import { ApiError, invalidRequest, readJson, requireHouseholdRole, withApiUser } from '../../../../../server/resources';

interface LatestRevisionRow {
  readonly revision: number;
  readonly reopened: boolean;
}

async function latestRevision(client: PoolClient, householdId: string, competence: string): Promise<LatestRevisionRow | undefined> {
  const result = await client.query<LatestRevisionRow>(
    `SELECT close_revision.revision, reopen_event.id IS NOT NULL AS reopened
     FROM monthly_close_revisions AS close_revision
     LEFT JOIN monthly_close_reopen_events AS reopen_event
       ON reopen_event.household_id = close_revision.household_id
      AND reopen_event.revision_id = close_revision.id
     WHERE close_revision.household_id = $1 AND close_revision.competence = ($2 || '-01')::date
     ORDER BY close_revision.revision DESC LIMIT 1`, [householdId, competence],
  );
  return result.rows[0];
}

export async function POST(request: Request): Promise<Response> {
  return withApiUser(request, async (client, user) => {
    const input = monthlyClosePeriodInputSchema.safeParse(await readJson(request));
    if (!input.success) return invalidRequest();
    const { householdId, competence } = input.data;
    return withMonthlyCloseTransaction(client, user.userId, householdId, competence, async () => {
      await requireHouseholdRole(client, householdId, false);
      const latest = await latestRevision(client, householdId, competence);
      if (latest !== undefined && !latest.reopened) throw new ApiError(409, 'Competence is already closed');

      const snapshot = await readMonthlyClosePreview(client, householdId, competence);
      if (!snapshot.canClose) throw new ApiError(409, 'Monthly close has unresolved blockers');

      const result = await client.query<{ readonly id: string; readonly revision: number; readonly closed_at: Date }>(
        `INSERT INTO monthly_close_revisions (household_id, competence, revision, snapshot, closed_by)
         VALUES ($1, ($2 || '-01')::date, $3, $4::jsonb, $5)
         RETURNING id, revision, closed_at`,
        [householdId, competence, (latest?.revision ?? 0) + 1, JSON.stringify(snapshot), user.userId],
      );
      return Response.json(monthlyCloseRevisionResponseSchema.parse({
        id: result.rows[0]!.id, householdId, competence, revision: result.rows[0]!.revision,
        closedBy: user.userId, closedAt: result.rows[0]!.closed_at.toISOString(), reopenedAt: null,
        reopenReason: null, reopenedBy: null, snapshot,
      }), { status: 201 });
    });
  });
}
