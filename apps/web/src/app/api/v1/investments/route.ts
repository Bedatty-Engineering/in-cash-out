import { investmentListQuerySchema } from '@in-cash-out/contracts/investment';

import { invalidRequest, requireHouseholdRole, withApiUser } from '../../../../server/resources';
import { investmentCents, investmentDate, investmentMovementDto, type InvestmentRow } from '../../../../server/investment-ledger';

interface InvestmentLedgerSnapshotRow extends Record<string, unknown> {
  readonly opening: InvestmentRow | null;
  readonly balance_cents: string | null;
  readonly history: readonly InvestmentRow[];
}

export async function GET(request: Request): Promise<Response> {
  return withApiUser(request, async (client) => {
    const query = investmentListQuerySchema.safeParse(Object.fromEntries(new URL(request.url).searchParams));
    if (!query.success) return invalidRequest();
    const { householdId, limit, cursorCreatedAt, cursorId } = query.data;
    await requireHouseholdRole(client, householdId, false);
    const result = await client.query<InvestmentLedgerSnapshotRow>(
      `WITH local_today AS (
         SELECT (CURRENT_TIMESTAMP AT TIME ZONE 'America/Sao_Paulo')::date AS as_of_date
       ), opening AS (
         SELECT id, household_id, as_of_date, balance_cents, created_at
         FROM investment_openings
         WHERE household_id = $1 AND as_of_date <= (SELECT as_of_date FROM local_today)
       ), history AS (
         SELECT movement.id, movement.household_id, movement.kind, movement.amount_cents::text AS amount_cents,
           movement.movement_date, movement.reason, movement.investment_name, movement.institution_name, movement.source_account_id,
           movement.destination_account_id, movement.status, movement.reversed_at, movement.reversal_reason,
           to_char(movement.created_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') AS created_at,
           to_char(movement.updated_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') AS updated_at,
           account.name AS account_name,
           to_char(movement.created_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"') AS cursor_created_at
         FROM investment_movements movement
         LEFT JOIN accounts account ON account.household_id = movement.household_id
           AND account.id = COALESCE(movement.source_account_id, movement.destination_account_id)
         WHERE movement.household_id = $1
           AND ($2::timestamptz IS NULL OR (movement.created_at, movement.id) < ($2::timestamptz, $3::uuid))
         ORDER BY movement.created_at DESC, movement.id DESC LIMIT $4
       )
       SELECT (
         SELECT jsonb_build_object('id', opening.id, 'household_id', opening.household_id,
           'as_of_date', opening.as_of_date, 'balance_cents', opening.balance_cents::text,
           'created_at', opening.created_at)
         FROM opening
       ) AS opening,
       (
         SELECT COALESCE(sum(CASE WHEN movement.kind = 'withdrawal' THEN -movement.amount_cents ELSE movement.amount_cents END), 0)::text
         FROM investment_movements movement CROSS JOIN local_today
         WHERE movement.household_id = $1 AND movement.status = 'completed'
           AND movement.movement_date <= local_today.as_of_date
       ) AS balance_cents,
       COALESCE((SELECT jsonb_agg(to_jsonb(history) ORDER BY history.cursor_created_at DESC, history.id DESC) FROM history), '[]'::jsonb) AS history`,
      [householdId, cursorCreatedAt ?? null, cursorId ?? null, limit + 1],
    );
    const snapshot = result.rows[0];
    if (snapshot === undefined) throw new Error('Investment ledger snapshot query returned no row');
    const rows = snapshot.history;
    const hasMore = rows.length > limit;
    const page = rows.slice(0, limit);
    const last = page.at(-1);
    const opening = snapshot.opening;
    return Response.json({
      opening: opening === null ? null : {
        id: opening['id'], householdId, asOfDate: investmentDate(opening['as_of_date']),
        balanceCents: investmentCents(opening['balance_cents']), createdAt: opening['created_at'],
      },
      balanceCents: snapshot.balance_cents === null ? 0 : investmentCents(snapshot.balance_cents),
      items: page.map(investmentMovementDto),
      nextCursor: hasMore && last !== undefined ? { createdAt: last.cursor_created_at, id: last['id'] } : null,
    });
  });
}
