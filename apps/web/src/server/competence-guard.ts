import type { PoolClient } from 'pg';

import { CLOSED_COMPETENCE_CODE, CLOSED_COMPETENCE_MESSAGE } from '../lib/api-error';
import { ApiError } from './resources';

export async function requireCompetencesOpen(
  client: PoolClient,
  householdId: string,
  competences: readonly string[],
): Promise<void> {
  const orderedCompetences = [...new Set(competences)].sort();
  for (const competence of orderedCompetences) {
    await client.query('SELECT pg_advisory_xact_lock(hashtextextended($1, 0))', [
      `monthly-close:${householdId}:${competence}`,
    ]);
  }

  for (const competence of orderedCompetences) {
    const result = await client.query<{ readonly reopened: boolean }>(
      `SELECT reopen_event.id IS NOT NULL AS reopened
       FROM monthly_close_revisions AS close_revision
       LEFT JOIN monthly_close_reopen_events AS reopen_event
         ON reopen_event.household_id = close_revision.household_id
        AND reopen_event.revision_id = close_revision.id
       WHERE close_revision.household_id = $1
         AND close_revision.competence = ($2 || '-01')::date
       ORDER BY close_revision.revision DESC LIMIT 1`,
      [householdId, competence],
    );
    if (result.rows[0] !== undefined && !result.rows[0].reopened) {
      throw new ApiError(409, CLOSED_COMPETENCE_MESSAGE, CLOSED_COMPETENCE_CODE);
    }
  }
}

export async function requireAccountOpeningDoesNotAffectClosedPeriods(
  client: PoolClient,
  householdId: string,
  asOfDate: string,
): Promise<void> {
  await client.query('SELECT pg_advisory_xact_lock(hashtextextended($1, 0))', [
    `monthly-close-household:${householdId}`,
  ]);
  const result = await client.query<{ readonly competence: string }>(
    `WITH latest_revisions AS (
       SELECT DISTINCT ON (competence) id, competence
       FROM monthly_close_revisions
       WHERE household_id = $1
       ORDER BY competence, revision DESC
     )
     SELECT to_char(close_revision.competence, 'YYYY-MM') AS competence
     FROM latest_revisions AS close_revision
     LEFT JOIN monthly_close_reopen_events AS reopen_event
       ON reopen_event.household_id = $1
      AND reopen_event.revision_id = close_revision.id
     WHERE reopen_event.id IS NULL
       AND (close_revision.competence + INTERVAL '1 month' - INTERVAL '1 day')::date >= $2::date
     ORDER BY close_revision.competence
     LIMIT 1`,
    [householdId, asOfDate],
  );
  if (result.rows[0] !== undefined) throw new ApiError(409, CLOSED_COMPETENCE_MESSAGE, CLOSED_COMPETENCE_CODE);
}

export async function lockTransactionPeriod(
  client: PoolClient,
  householdId: string,
  transactionId: string,
): Promise<{ readonly competence: string; readonly status: string } | undefined> {
  const result = await client.query<{ readonly competence: string; readonly status: string }>(
    `SELECT to_char(accounting_period, 'YYYY-MM') AS competence, status
     FROM transactions
     WHERE household_id = $1 AND id = $2 AND deleted_at IS NULL
     FOR UPDATE`,
    [householdId, transactionId],
  );
  return result.rows[0];
}
