import { z } from 'zod';

import { accountTransferCreateSchema } from '@in-cash-out/contracts/account-transfer';
import { accountTransferDto, type TransferRow } from '../../../../server/account-transfer-dto';
import { withIdempotency } from '../../../../server/idempotency';
import { invalidRequest, readJson, requireHouseholdRole, withApiUser } from '../../../../server/resources';

const querySchema = z.object({ householdId: z.string().uuid(), limit: z.coerce.number().int().min(1).max(100).default(50), offset: z.coerce.number().int().min(0).max(100_000).default(0) }).strict();

export async function GET(request: Request): Promise<Response> {
  return withApiUser(request, async (client) => {
    const input = querySchema.safeParse(Object.fromEntries(new URL(request.url).searchParams));
    if (!input.success) return invalidRequest();
    await requireHouseholdRole(client, input.data.householdId, false);
    const result = await client.query<TransferRow>(
      'SELECT * FROM account_transfers WHERE household_id = $1 ORDER BY effective_date DESC, created_at DESC, id DESC LIMIT $2 OFFSET $3',
      [input.data.householdId, input.data.limit, input.data.offset],
    );
    return Response.json(result.rows.map(accountTransferDto));
  });
}

export async function POST(request: Request): Promise<Response> {
  return withApiUser(request, async (client, user) => {
    const input = accountTransferCreateSchema.safeParse(await readJson(request));
    if (!input.success || request.headers.get('idempotency-key') === null) return invalidRequest();
    await requireHouseholdRole(client, input.data.householdId, false);
    return withIdempotency(client, request, {
      actorId: user.userId, householdId: input.data.householdId, operation: 'create_account_transfer', payload: input.data,
    }, async () => {
      const transfer = input.data;
      const result = await client.query<TransferRow>(
        `INSERT INTO account_transfers
           (household_id, kind, description, amount_cents, competence, effective_date, status, source_account_id, destination_account_id)
         VALUES ($1, $2, $3, $4, $5::date, $6::date, $7, $8, $9) RETURNING *`,
        [transfer.householdId, transfer.kind, transfer.description, transfer.amountCents, transfer.competence,
          transfer.effectiveDate, transfer.status, transfer.sourceAccountId ?? null, transfer.destinationAccountId ?? null],
      );
      return Response.json(accountTransferDto(result.rows[0]!), { status: 201 });
    });
  });
}
