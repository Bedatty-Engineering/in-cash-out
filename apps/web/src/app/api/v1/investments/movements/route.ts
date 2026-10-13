import { investmentMovementCreateSchema } from '@in-cash-out/contracts/investment';

import { invalidRequest, readJson, requireHouseholdRole, withApiUser } from '../../../../../server/resources';
import { withIdempotency } from '../../../../../server/idempotency';
import { investmentMovementDto, validateInvestmentBalance, type InvestmentRow } from '../../../../../server/investment-ledger';

export async function POST(request: Request): Promise<Response> {
  return withApiUser(request, async (client, user) => {
    const input = investmentMovementCreateSchema.safeParse(await readJson(request));
    if (!input.success || request.headers.get('idempotency-key') === null) return invalidRequest();
    const movement = input.data;
    await requireHouseholdRole(client, movement.householdId, false);
    return withIdempotency(client, request, {
      actorId: user.userId, householdId: movement.householdId, operation: 'create_investment_movement', payload: movement,
    }, async () => {
      const result = await client.query<InvestmentRow>(
        `INSERT INTO investment_movements
         (household_id, kind, amount_cents, movement_date, reason, investment_name, institution_name, source_account_id, destination_account_id, status)
         VALUES ($1, $2, $3, $4::date, $5, $6, $7, $8, $9, $10) RETURNING *`,
        [movement.householdId, movement.kind, movement.amountCents, movement.movementDate, movement.reason,
          movement.kind === 'valuation_adjustment' ? null : movement.investmentName,
          movement.kind === 'valuation_adjustment' ? null : movement.institutionName,
          movement.kind === 'contribution' ? movement.sourceAccountId ?? null : null,
          movement.kind === 'withdrawal' ? movement.destinationAccountId ?? null : null, movement.status],
      );
      await validateInvestmentBalance(client, movement.householdId, movement.movementDate);
      const row = result.rows[0];
      if (row === undefined) throw new Error('Investment movement insert returned no row');
      return Response.json(investmentMovementDto(row), { status: 201 });
    });
  });
}
