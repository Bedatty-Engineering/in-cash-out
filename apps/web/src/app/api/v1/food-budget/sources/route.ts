import { foodBudgetSourceCreateSchema } from '@in-cash-out/contracts/food-budget';

import { readBudget } from '../route';
import { invalidRequest, readJson, requireHouseholdRole, withApiUser } from '../../../../../server/resources';
import { requireCompetencesOpen } from '../../../../../server/competence-guard';

export async function POST(request: Request): Promise<Response> {
  return withApiUser(request, async (client) => {
    const input = foodBudgetSourceCreateSchema.safeParse(await readJson(request));
    if (!input.success) return invalidRequest();

    await requireHouseholdRole(client, input.data.householdId, true);
    await requireCompetencesOpen(client, input.data.householdId, [input.data.competence]);

    const total = await client.query<{ readonly total_cents: string }>(
      `SELECT COALESCE(sum(COALESCE(adjustment.limit_cents, source.limit_cents)), 0)::text AS total_cents
       FROM food_budget_sources AS source
       LEFT JOIN food_budget_source_monthly_amounts AS adjustment
         ON adjustment.household_id = source.household_id
        AND adjustment.source_id = source.id
        AND adjustment.competence = ($2 || '-01')::date
       WHERE source.household_id = $1 AND source.start_competence <= ($2 || '-01')::date
         AND (source.end_competence IS NULL OR source.end_competence >= ($2 || '-01')::date)
         AND source.deleted_at IS NULL`,
      [input.data.householdId, input.data.competence],
    );
    const currentTotal = Number(total.rows[0]?.total_cents ?? '0');
    if (!Number.isSafeInteger(currentTotal + input.data.limitCents)) {
      return Response.json({ title: 'The monthly Food budget total exceeds the supported limit.' }, { status: 400 });
    }

    await client.query(
      `INSERT INTO food_budget_sources (household_id, name, limit_cents, start_competence, responsible_party)
       VALUES ($1, $2, $3, ($4 || '-01')::date, $5)`,
      [input.data.householdId, input.data.name, input.data.limitCents, input.data.competence, input.data.responsibleParty],
    );

    const view = await readBudget(client, input.data.householdId, input.data.competence);
    return new Response(view.body, { headers: view.headers, status: 201 });
  });
}
