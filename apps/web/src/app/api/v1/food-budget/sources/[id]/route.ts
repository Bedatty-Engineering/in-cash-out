import { foodBudgetSourceUpdateSchema } from '@in-cash-out/contracts/food-budget';
import type { PoolClient } from 'pg';
import { z } from 'zod';

import { readBudget } from '../../route';
import { invalidRequest, notFound, readJson, requireHouseholdRole, withApiUser } from '../../../../../../server/resources';
import { requireCompetencesOpen } from '../../../../../../server/competence-guard';

const idSchema = z.string().uuid();

interface SourceRow {
  readonly start_competence: string;
}

async function findActiveSource(client: PoolClient, id: string, householdId: string, competence: string): Promise<SourceRow | undefined> {
  const result = await client.query<SourceRow>(
    `SELECT start_competence::text AS start_competence FROM food_budget_sources
     WHERE id = $1 AND household_id = $2 AND deleted_at IS NULL
       AND start_competence <= ($3 || '-01')::date
       AND (end_competence IS NULL OR end_competence >= ($3 || '-01')::date)
     FOR UPDATE`,
    [id, householdId, competence],
  );
  return result.rows[0];
}

export async function PATCH(request: Request, context: { params: Promise<{ id: string }> }): Promise<Response> {
  return withApiUser(request, async (client) => {
    const { id } = await context.params;
    const input = foodBudgetSourceUpdateSchema.safeParse(await readJson(request));
    if (!idSchema.safeParse(id).success || !input.success) return invalidRequest();

    await requireHouseholdRole(client, input.data.householdId, true);
    await requireCompetencesOpen(client, input.data.householdId, [input.data.competence]);
    const existing = await findActiveSource(client, id, input.data.householdId, input.data.competence);
    if (existing === undefined) return notFound();

    const otherSources = await client.query<{ readonly total_cents: string }>(
      `SELECT COALESCE(sum(COALESCE(adjustment.limit_cents, source.limit_cents)), 0)::text AS total_cents
       FROM food_budget_sources AS source
       LEFT JOIN food_budget_source_monthly_amounts AS adjustment
         ON adjustment.household_id = source.household_id
        AND adjustment.source_id = source.id
        AND adjustment.competence = ($3 || '-01')::date
       WHERE source.household_id = $1 AND source.id <> $2 AND source.start_competence <= ($3 || '-01')::date
         AND (source.end_competence IS NULL OR source.end_competence >= ($3 || '-01')::date)
         AND source.deleted_at IS NULL`,
      [input.data.householdId, id, input.data.competence],
    );
    if (!Number.isSafeInteger(Number(otherSources.rows[0]?.total_cents ?? '0') + input.data.limitCents)) {
      return Response.json({ title: 'The monthly Food budget total exceeds the supported limit.' }, { status: 400 });
    }

    if (existing.start_competence < `${input.data.competence}-01`) {
      await client.query(
        `UPDATE food_budget_sources SET end_competence = date_trunc('month', ($3 || '-01')::date - INTERVAL '1 month')::date
         WHERE id = $1 AND household_id = $2`,
        [id, input.data.householdId, input.data.competence],
      );
      const newVersion = await client.query<{ readonly id: string }>(
        `INSERT INTO food_budget_sources (household_id, name, limit_cents, start_competence, responsible_party)
         VALUES ($1, $2, $3, ($4 || '-01')::date, $5) RETURNING id`,
        [input.data.householdId, input.data.name, input.data.limitCents, input.data.competence, input.data.responsibleParty],
      );
      const newSourceId = newVersion.rows[0]?.id;
      if (newSourceId === undefined) throw new Error('Expected the recurring food source version to be created');
      await client.query(
        `INSERT INTO food_budget_source_monthly_amounts (household_id, source_id, competence, limit_cents)
         SELECT household_id, $3, competence, limit_cents
         FROM food_budget_source_monthly_amounts
         WHERE household_id = $1 AND source_id = $2 AND competence >= ($4 || '-01')::date
         ON CONFLICT (household_id, source_id, competence) DO UPDATE SET limit_cents = EXCLUDED.limit_cents`,
        [input.data.householdId, id, newSourceId, input.data.competence],
      );
    } else {
      await client.query(
        `UPDATE food_budget_sources SET name = $3, limit_cents = $4, responsible_party = $5
         WHERE id = $1 AND household_id = $2`,
        [id, input.data.householdId, input.data.name, input.data.limitCents, input.data.responsibleParty],
      );
    }

    return readBudget(client, input.data.householdId, input.data.competence);
  });
}

export async function DELETE(request: Request, context: { params: Promise<{ id: string }> }): Promise<Response> {
  return withApiUser(request, async (client) => {
    const { id } = await context.params;
    const input = foodBudgetSourceUpdateSchema.pick({ householdId: true, competence: true }).safeParse(await readJson(request));
    if (!idSchema.safeParse(id).success || !input.success) return invalidRequest();

    await requireHouseholdRole(client, input.data.householdId, true);
    await requireCompetencesOpen(client, input.data.householdId, [input.data.competence]);
    const existing = await findActiveSource(client, id, input.data.householdId, input.data.competence);
    if (existing === undefined) return notFound();

    if (existing.start_competence < `${input.data.competence}-01`) {
      await client.query(
        `UPDATE food_budget_sources SET end_competence = date_trunc('month', ($3 || '-01')::date - INTERVAL '1 month')::date
         WHERE id = $1 AND household_id = $2`,
        [id, input.data.householdId, input.data.competence],
      );
    } else {
      await client.query(
        `UPDATE food_budget_sources SET deleted_at = clock_timestamp()
         WHERE id = $1 AND household_id = $2`,
        [id, input.data.householdId],
      );
    }

    return readBudget(client, input.data.householdId, input.data.competence);
  });
}
