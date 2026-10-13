import { foodBudgetSourceMonthlyAmountSchema } from '@in-cash-out/contracts/food-budget';
import { z } from 'zod';

import { readBudget } from '../../../route';
import { invalidRequest, notFound, readJson, requireHouseholdRole, withApiUser } from '../../../../../../../server/resources';
import { requireCompetencesOpen } from '../../../../../../../server/competence-guard';

const idSchema = z.string().uuid();

export async function PUT(request: Request, context: { params: Promise<{ id: string }> }): Promise<Response> {
  return withApiUser(request, async (client) => {
    const { id } = await context.params;
    const input = foodBudgetSourceMonthlyAmountSchema.safeParse(await readJson(request));
    if (!idSchema.safeParse(id).success || !input.success) return invalidRequest();

    await requireHouseholdRole(client, input.data.householdId, true);
    await requireCompetencesOpen(client, input.data.householdId, [input.data.competence]);
    const source = await client.query<{ readonly id: string }>(
      `SELECT id FROM food_budget_sources
       WHERE id = $1 AND household_id = $2 AND deleted_at IS NULL
         AND start_competence <= ($3 || '-01')::date
         AND (end_competence IS NULL OR end_competence >= ($3 || '-01')::date)
       FOR UPDATE`,
      [id, input.data.householdId, input.data.competence],
    );
    if (source.rowCount !== 1) return notFound();

    const others = await client.query<{ readonly total_cents: string }>(
      `SELECT COALESCE(sum(COALESCE(adjustment.limit_cents, benefit.limit_cents)), 0)::text AS total_cents
       FROM food_budget_sources AS benefit
       LEFT JOIN food_budget_source_monthly_amounts AS adjustment
         ON adjustment.household_id = benefit.household_id
        AND adjustment.source_id = benefit.id
        AND adjustment.competence = ($3 || '-01')::date
       WHERE benefit.household_id = $1 AND benefit.id <> $2
         AND benefit.start_competence <= ($3 || '-01')::date
         AND (benefit.end_competence IS NULL OR benefit.end_competence >= ($3 || '-01')::date)
         AND benefit.deleted_at IS NULL`,
      [input.data.householdId, id, input.data.competence],
    );
    if (!Number.isSafeInteger(Number(others.rows[0]?.total_cents ?? 0) + input.data.limitCents)) {
      return Response.json({ title: 'The monthly Food budget total exceeds the supported limit.' }, { status: 400 });
    }

    await client.query(
      `INSERT INTO food_budget_source_monthly_amounts (household_id, source_id, competence, limit_cents)
       VALUES ($1, $2, ($3 || '-01')::date, $4)
       ON CONFLICT (household_id, source_id, competence)
       DO UPDATE SET limit_cents = EXCLUDED.limit_cents`,
      [input.data.householdId, id, input.data.competence, input.data.limitCents],
    );
    return readBudget(client, input.data.householdId, input.data.competence);
  });
}
