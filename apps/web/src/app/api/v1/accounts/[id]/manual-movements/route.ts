import { accountManualMovementCreateSchema, accountQuerySchema } from '@in-cash-out/contracts/account';

import { requireCompetencesOpen } from '../../../../../../server/competence-guard';
import { withIdempotency } from '../../../../../../server/idempotency';
import { invalidRequest, readJson, requireHouseholdRole, withApiUser } from '../../../../../../server/resources';

interface ManualMovementRow extends Record<string, unknown> {
  readonly amount_cents: string | number;
  readonly effective_date: string | Date;
}

function movementDto(row: ManualMovementRow) {
  return {
    id: row['id'], accountId: row['account_id'], kind: row['kind'],
    amountCents: Number(row['amount_cents']), effectiveDate: row['effective_date'] instanceof Date
      ? row['effective_date'].toISOString().slice(0, 10) : String(row['effective_date']).slice(0, 10),
    description: row['description'], status: row['status'], reversalReason: row['reversal_reason'] ?? null,
    createdAt: row['created_at'], updatedAt: row['updated_at'],
  };
}

export async function GET(request: Request, context: { readonly params: Promise<{ readonly id: string }> }): Promise<Response> {
  return withApiUser(request, async (client) => {
    const query = accountQuerySchema.safeParse(Object.fromEntries(new URL(request.url).searchParams));
    if (!query.success) return invalidRequest();
    await requireHouseholdRole(client, query.data.householdId, false);
    const { id } = await context.params;
    const result = await client.query<ManualMovementRow>(
      `SELECT id, account_id, kind, amount_cents, effective_date, description, status, reversal_reason, created_at, updated_at
       FROM account_manual_movements WHERE household_id = $1 AND account_id = $2
       ORDER BY effective_date DESC, created_at DESC, id DESC LIMIT $3 OFFSET $4`,
      [query.data.householdId, id, query.data.limit, query.data.offset],
    );
    return Response.json(result.rows.map(movementDto));
  });
}

export async function POST(request: Request, context: { readonly params: Promise<{ readonly id: string }> }): Promise<Response> {
  return withApiUser(request, async (client, user) => {
    const input = accountManualMovementCreateSchema.safeParse(await readJson(request));
    if (!input.success || request.headers.get('idempotency-key') === null) return invalidRequest();
    await requireHouseholdRole(client, input.data.householdId, false);
    const { id } = await context.params;
    return withIdempotency(client, request, {
      actorId: user.userId, householdId: input.data.householdId,
      operation: `create_account_manual_movement:${id}`, payload: input.data,
    }, async () => {
      const account = await client.query<{ readonly as_of_date: string | Date }>(
        `SELECT opening.as_of_date FROM accounts account
         JOIN account_opening_snapshots opening ON opening.household_id = account.household_id AND opening.account_id = account.id
         WHERE account.household_id = $1 AND account.id = $2 AND account.active AND account.deleted_at IS NULL
         AND account.balance_class IN ('asset', 'credit_card_liability')`, [input.data.householdId, id],
      );
      const openingDate = account.rows[0]?.as_of_date;
      if (openingDate === undefined) return invalidRequest();
      const opening = openingDate instanceof Date ? openingDate.toISOString().slice(0, 10) : String(openingDate).slice(0, 10);
      if (input.data.effectiveDate <= opening || input.data.effectiveDate > new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo' }).format(new Date())) return invalidRequest();
      await requireCompetencesOpen(client, input.data.householdId, [input.data.effectiveDate.slice(0, 7)]);
      const result = await client.query<ManualMovementRow>(
        `INSERT INTO account_manual_movements (household_id, account_id, kind, amount_cents, effective_date, description)
         VALUES ($1, $2, $3, $4, $5::date, $6)
         RETURNING id, account_id, kind, amount_cents, effective_date, description, status, reversal_reason, created_at, updated_at`,
        [input.data.householdId, id, input.data.kind, input.data.amountCents, input.data.effectiveDate, input.data.description],
      );
      const row = result.rows[0];
      if (row === undefined) throw new Error('Account manual movement insert returned no row');
      return Response.json(movementDto(row), { status: 201 });
    });
  });
}
