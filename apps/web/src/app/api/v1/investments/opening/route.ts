import { investmentOpeningCreateSchema } from '@in-cash-out/contracts/investment';

import { ApiError, invalidRequest, readJson, requireHouseholdRole, withApiUser } from '../../../../../server/resources';
import { withIdempotency } from '../../../../../server/idempotency';
import { investmentCents, investmentDate, type InvestmentRow } from '../../../../../server/investment-ledger';

export async function POST(request: Request): Promise<Response> {
  return withApiUser(request, async (client, user) => {
    const input = investmentOpeningCreateSchema.safeParse(await readJson(request));
    if (!input.success || request.headers.get('idempotency-key') === null) return invalidRequest();
    await requireHouseholdRole(client, input.data.householdId, false);
    return withIdempotency(client, request, {
      actorId: user.userId, householdId: input.data.householdId, operation: 'create_investment_opening', payload: input.data,
    }, async () => {
      const result = await client.query<InvestmentRow>(
        'INSERT INTO investment_openings (household_id, as_of_date, balance_cents) VALUES ($1, $2::date, $3) ON CONFLICT (household_id) DO NOTHING RETURNING *',
        [input.data.householdId, input.data.asOfDate, input.data.balanceCents],
      );
      const row = result.rows[0];
      if (row === undefined) throw new ApiError(409, 'Investment opening snapshot already exists');
      return Response.json({ id: row['id'], householdId: row['household_id'], asOfDate: investmentDate(row['as_of_date']), balanceCents: investmentCents(row['balance_cents']), createdAt: row['created_at'] }, { status: 201 });
    });
  });
}
