import { z } from 'zod';

import { fundPixRepaymentCreateSchema } from '@in-cash-out/contracts/fund-pix';
import { calculateFundPixReceivable } from '@in-cash-out/domain/fund-pix';
import { ApiError, invalidRequest, notFound, readJson, requireHouseholdRole, withApiUser } from '../../../../../../server/resources';
import { withIdempotency } from '../../../../../../server/idempotency';

const idSchema = z.string().uuid();

function brazilToday(): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo' }).format(new Date());
}

function dateOnly(value: Date | string | null): string | null {
  if (value === null) return null;
  return value instanceof Date ? value.toISOString().slice(0, 10) : value.slice(0, 10);
}

export async function POST(request: Request, context: { params: Promise<{ id: string }> }): Promise<Response> {
  return withApiUser(request, async (client, user) => {
    const { id } = await context.params;
    const input = fundPixRepaymentCreateSchema.safeParse(await readJson(request));
    if (!idSchema.safeParse(id).success || !input.success || request.headers.get('idempotency-key') === null) return invalidRequest();
    await requireHouseholdRole(client, input.data.householdId, false);
    return withIdempotency(client, request, {
      actorId: user.userId, householdId: input.data.householdId,
      operation: `create_fund_pix_repayment:${id}`, payload: input.data,
    }, async () => {
      const advanceResult = await client.query<{
        readonly id: string; readonly principal_cents: string; readonly due_date: Date | string | null; readonly status: string;
      }>(
        'SELECT id, principal_cents::text, due_date, status FROM fund_pix_advances WHERE id = $1 AND household_id = $2 FOR UPDATE',
        [id, input.data.householdId],
      );
      const advance = advanceResult.rows[0];
      if (advance === undefined) return notFound();
      if (advance.status === 'cancelled' || advance.status === 'repaid') throw new ApiError(409, 'This loan balance cannot accept another repayment');
      const existing = await client.query<{ readonly amount_cents: string; readonly status: 'paid' | 'reversed' }>(
        'SELECT amount_cents::text, status FROM fund_pix_repayments WHERE household_id = $1 AND advance_id = $2',
        [input.data.householdId, id],
      );
      const current = calculateFundPixReceivable({
        principalCents: Number(advance.principal_cents), dueDate: dateOnly(advance.due_date),
        asOfDate: brazilToday(), repayments: existing.rows.map((row) => ({ amountCents: Number(row.amount_cents), status: row.status })),
      });
      if (input.data.amountCents > current.outstandingCents) throw new ApiError(409, 'Repayment cannot exceed the outstanding loan principal');

      const result = await client.query<{
        readonly id: string; readonly amount_cents: string; readonly paid_at: string; readonly destination_account_id: string;
        readonly destination_account_name: string;
      }>(
        `INSERT INTO fund_pix_repayments (household_id, advance_id, amount_cents, destination_account_id, paid_at, status)
         SELECT $1, $2, $3, account.id, ($5::date::timestamp AT TIME ZONE 'America/Sao_Paulo'), 'paid'
         FROM accounts account
         WHERE account.household_id = $1 AND account.id = $4 AND account.active = true AND account.deleted_at IS NULL
           AND account.balance_class = 'asset'
         RETURNING id, amount_cents::text, to_char(paid_at AT TIME ZONE 'America/Sao_Paulo', 'YYYY-MM-DD') AS paid_at, destination_account_id,
           (SELECT name FROM accounts WHERE household_id = $1 AND id = destination_account_id) AS destination_account_name`,
        [input.data.householdId, id, input.data.amountCents, input.data.destinationAccountId, input.data.paidAt],
      );
      const repayment = result.rows[0];
      if (repayment === undefined) throw new ApiError(400, 'Choose an active asset account');
      const accountImpact = await client.query<{ readonly account_impact_cents: string }>(
        `SELECT COALESCE(sum(amount_cents), 0)::text AS account_impact_cents FROM account_postings
         WHERE household_id = $1 AND source_type = 'fund_pix_repayment' AND source_id = $2`,
        [input.data.householdId, repayment.id],
      );
      const updated = await client.query<{ readonly status: string }>(
        'SELECT status FROM fund_pix_advances WHERE household_id = $1 AND id = $2', [input.data.householdId, id],
      );
      return Response.json({
        id: repayment.id, advanceId: id, amountCents: Number(repayment.amount_cents), paidAt: repayment.paid_at,
        destinationAccountId: repayment.destination_account_id, destinationAccountName: repayment.destination_account_name,
        status: 'paid', accountImpactCents: Number(accountImpact.rows[0]?.account_impact_cents ?? '0'),
        receivableStatus: updated.rows[0]?.status ?? 'open',
      }, { status: 201 });
    });
  });
}
