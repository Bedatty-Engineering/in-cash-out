import { foodBudgetQuerySchema, foodBudgetUpsertSchema } from '@in-cash-out/contracts/food-budget';
import type { PoolClient } from 'pg';

import { invalidRequest, readJson, requireHouseholdRole, withApiUser } from '../../../../server/resources';
import { requireCompetencesOpen } from '../../../../server/competence-guard';

function safeInteger(value: string | null): number | null {
  if (value === null) return null;
  const parsed = Number(value);
  if (!Number.isSafeInteger(parsed)) throw new RangeError('Food budget amount exceeds the supported safe integer range');
  return parsed;
}

export async function readBudget(client: PoolClient, householdId: string, competence: string): Promise<Response> {
  const result = await client.query<{
    readonly alerts: readonly { readonly competence: string; readonly createdAt: string; readonly consumedCents: number; readonly limitCents: number; readonly thresholdPercent: number }[];
    readonly consumed_cents: string;
    readonly limit_cents: string | null;
    readonly sources: readonly { readonly id: string; readonly name: string; readonly limitCents: number; readonly startCompetence: string; readonly responsibleParty: 'he' | 'she' | 'shared'; readonly monthlyOverrides: readonly { readonly competence: string; readonly limitCents: number }[] }[];
  }>(
    `SELECT COALESCE((
              SELECT sum(COALESCE(adjustment.limit_cents, source.limit_cents))::text
              FROM food_budget_sources AS source
              LEFT JOIN food_budget_source_monthly_amounts AS adjustment
                ON adjustment.household_id = source.household_id
               AND adjustment.source_id = source.id
               AND adjustment.competence = scope.competence
              WHERE source.household_id = scope.household_id
                AND source.start_competence <= scope.competence
                AND (source.end_competence IS NULL OR source.end_competence >= scope.competence)
                AND source.deleted_at IS NULL
            ), CASE WHEN EXISTS (
              SELECT 1 FROM food_budget_sources AS configured
              WHERE configured.household_id = scope.household_id
                AND configured.start_competence <= scope.competence
            ) THEN '0' ELSE budget.limit_cents::text END) AS limit_cents,
            COALESCE((
              SELECT sum(transaction_row.amount_cents)::text
              FROM transactions AS transaction_row
              JOIN categories AS category_row
                ON category_row.household_id = transaction_row.household_id
               AND category_row.id = transaction_row.category_id
              WHERE transaction_row.household_id = scope.household_id
                AND transaction_row.accounting_period = scope.competence
                AND transaction_row.type = 'expense'
                AND transaction_row.status = 'paid'
                AND transaction_row.deleted_at IS NULL
                AND category_row.name = 'Food'
                AND category_row.type = 'expense'
            ), '0') AS consumed_cents,
            COALESCE((
              SELECT jsonb_agg(jsonb_build_object(
                'competence', to_char(alert.competence, 'YYYY-MM'),
                'createdAt', alert.created_at,
                'consumedCents', alert.consumed_cents,
                'limitCents', alert.limit_cents,
                'thresholdPercent', alert.threshold_percent
              ) ORDER BY alert.threshold_percent)
              FROM food_budget_alerts AS alert
              WHERE alert.household_id = scope.household_id
                AND alert.competence = scope.competence
            ), '[]'::jsonb) AS alerts
            , COALESCE((
              SELECT jsonb_agg(jsonb_build_object(
                'id', source.id,
                'name', source.name,
                'limitCents', COALESCE(current_adjustment.limit_cents, source.limit_cents),
                'standardLimitCents', source.limit_cents,
                'startCompetence', to_char(source.start_competence, 'YYYY-MM'),
                'responsibleParty', source.responsible_party,
                'monthlyOverrides', COALESCE((
                  SELECT jsonb_agg(jsonb_build_object(
                    'competence', to_char(adjustment.competence, 'YYYY-MM'),
                    'limitCents', adjustment.limit_cents
                  ) ORDER BY adjustment.competence)
                  FROM food_budget_source_monthly_amounts AS adjustment
                  WHERE adjustment.household_id = source.household_id
                    AND adjustment.source_id = source.id
                    AND adjustment.competence >= scope.competence
                    AND adjustment.competence < (date_trunc('year', scope.competence) + INTERVAL '2 years')::date
                ), '[]'::jsonb)
              ) ORDER BY source.created_at, source.id)
              FROM food_budget_sources AS source
              LEFT JOIN food_budget_source_monthly_amounts AS current_adjustment
                ON current_adjustment.household_id = source.household_id
               AND current_adjustment.source_id = source.id
               AND current_adjustment.competence = scope.competence
              WHERE source.household_id = scope.household_id
                AND source.start_competence <= scope.competence
                AND (source.end_competence IS NULL OR source.end_competence >= scope.competence)
                AND source.deleted_at IS NULL
            ), '[]'::jsonb) AS sources
     FROM (SELECT $1::uuid AS household_id, ($2 || '-01')::date AS competence) AS scope
     LEFT JOIN food_budgets AS budget
       ON budget.household_id = scope.household_id
      AND budget.competence = scope.competence`,
    [householdId, competence],
  );
  const row = result.rows[0];
  if (row === undefined) throw new Error('Food budget query returned no row');
  const limitCents = safeInteger(row.limit_cents);
  const consumedCents = safeInteger(row.consumed_cents) ?? 0;
  const membership = await client.query<{ readonly role: string }>(
    `SELECT role FROM household_members
     WHERE household_id = $1
       AND user_id = current_setting('request.jwt.claim.sub', true)::uuid`,
    [householdId],
  );
  return Response.json({
    competence,
    canEdit: membership.rows[0]?.role === 'administrator',
    limitCents,
    sources: row.sources,
    consumedCents,
    availableCents: limitCents === null ? null : limitCents - consumedCents,
    consumptionPercent: limitCents === null ? null : limitCents === 0 ? 0 : (consumedCents / limitCents) * 100,
    alerts: row.alerts,
  });
}

export async function GET(request: Request): Promise<Response> {
  return withApiUser(request, async (client) => {
    const input = foodBudgetQuerySchema.safeParse(Object.fromEntries(new URL(request.url).searchParams));
    if (!input.success) return invalidRequest();
    await requireHouseholdRole(client, input.data.householdId, false);
    return readBudget(client, input.data.householdId, input.data.competence);
  });
}

export async function PUT(request: Request): Promise<Response> {
  return withApiUser(request, async (client) => {
    const input = foodBudgetUpsertSchema.safeParse(await readJson(request));
    if (!input.success) return invalidRequest();
    await requireHouseholdRole(client, input.data.householdId, true);
    await requireCompetencesOpen(client, input.data.householdId, [input.data.competence]);
    const sources = await client.query(
      `SELECT 1 FROM food_budget_sources
       WHERE household_id = $1 AND start_competence <= ($2 || '-01')::date LIMIT 1`,
      [input.data.householdId, input.data.competence],
    );
    if (sources.rowCount !== 0) {
      return Response.json({ title: 'Manage the named food benefit sources instead of replacing their total.' }, { status: 409 });
    }
    await client.query(
      `INSERT INTO food_budgets (household_id, competence, limit_cents)
       VALUES ($1, ($2 || '-01')::date, $3)
       ON CONFLICT (household_id, competence)
       DO UPDATE SET limit_cents = EXCLUDED.limit_cents, updated_at = clock_timestamp()`,
      [input.data.householdId, input.data.competence, input.data.limitCents],
    );
    return readBudget(client, input.data.householdId, input.data.competence);
  });
}
