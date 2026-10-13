import { z } from 'zod';

import { accountOpeningSchema, accountQuerySchema } from '@in-cash-out/contracts/account';

import { ApiError, invalidRequest, notFound, readJson, requireHouseholdRole, withApiUser } from '../../../../../../server/resources';
import { requireAccountOpeningDoesNotAffectClosedPeriods } from '../../../../../../server/competence-guard';

const idSchema = z.string().uuid();

function brazilToday(): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo' }).format(new Date());
}

export async function POST(request: Request, context: { params: Promise<{ id: string }> }): Promise<Response> {
  return withApiUser(request, async (client, user) => {
    const { id } = await context.params;
    const household = accountQuerySchema.pick({ householdId: true }).safeParse(Object.fromEntries(new URL(request.url).searchParams));
    const input = accountOpeningSchema.safeParse(await readJson(request));
    if (!idSchema.safeParse(id).success || !household.success || !input.success) return invalidRequest();
    if (input.data.asOfDate > brazilToday()) return invalidRequest();
    await requireHouseholdRole(client, household.data.householdId, true);
    const account = await client.query<{ readonly balance_class: string | null }>(
      'SELECT balance_class FROM accounts WHERE household_id = $1 AND id = $2 AND deleted_at IS NULL FOR UPDATE',
      [household.data.householdId, id],
    );
    if (account.rows[0] === undefined) return notFound();
    if (account.rows[0].balance_class === null) throw new ApiError(409, 'Account classification required');
    if (account.rows[0].balance_class === 'credit_card_liability' && input.data.balanceCents < 0) return invalidRequest();
    await requireAccountOpeningDoesNotAffectClosedPeriods(client, household.data.householdId, input.data.asOfDate);
    const result = await client.query<Record<string, unknown>>(
      `INSERT INTO account_opening_snapshots (household_id, account_id, balance_cents, as_of_date, actor_user_id)
       VALUES ($1, $2, $3, $4::date, $5)
       ON CONFLICT (account_id) DO NOTHING
       RETURNING id, to_char(as_of_date, 'YYYY-MM-DD') AS as_of_date, balance_cents, created_at`,
      [household.data.householdId, id, input.data.balanceCents, input.data.asOfDate, user.userId],
    );
    const row = result.rows[0];
    if (row === undefined) throw new ApiError(409, 'Account opening snapshot already exists');
    return Response.json({ id: row['id'], asOfDate: row['as_of_date'], balanceCents: Number(row['balance_cents']), confirmedBy: user.userId, confirmedAt: row['created_at'] }, { status: 201 });
  });
}
