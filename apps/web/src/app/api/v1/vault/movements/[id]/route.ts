import { z } from 'zod';

import { vaultMovementUpdateSchema } from '@in-cash-out/contracts/vault';
import { requireCompetencesOpen } from '../../../../../../server/competence-guard';
import { ApiError, invalidRequest, notFound, readJson, requireHouseholdRole, withApiUser } from '../../../../../../server/resources';
import { withIdempotency } from '../../../../../../server/idempotency';

const idSchema = z.string().uuid();

export async function PATCH(request: Request, context: { params: Promise<{ id: string }> }): Promise<Response> {
  return withApiUser(request, async (client, user) => {
    const { id } = await context.params;
    const input = vaultMovementUpdateSchema.safeParse(await readJson(request));
    if (!idSchema.safeParse(id).success || !input.success || request.headers.get('idempotency-key') === null) return invalidRequest();
    await requireHouseholdRole(client, input.data.householdId, false);
    return withIdempotency(client, request, {
      actorId: user.userId, householdId: input.data.householdId,
      operation: `update_vault_movement:${id}`, payload: input.data,
    }, async () => {
      const locked = await client.query<{ readonly status: string; readonly movement_date: string }>(
        'SELECT status, movement_date::text FROM vault_movements WHERE household_id = $1 AND id = $2 FOR UPDATE',
        [input.data.householdId, id],
      );
      const current = locked.rows[0];
      if (current === undefined) return notFound();
      if (current.status !== 'planned' && current.status !== 'completed') {
        throw new ApiError(409, 'Cancelled or reversed Vault movements cannot be edited');
      }
      if (current.status === 'completed') {
        if (input.data.accountId === null) throw new ApiError(400, 'Completed Vault movements require an account');
        const account = await client.query<{ readonly id: string }>(
          `SELECT account.id FROM accounts account
           JOIN account_opening_snapshots opening ON opening.household_id = account.household_id AND opening.account_id = account.id
           WHERE account.household_id = $1 AND account.id = $2 AND account.deleted_at IS NULL
             AND account.active AND account.balance_class = 'asset'`,
          [input.data.householdId, input.data.accountId],
        );
        if (account.rows[0] === undefined) throw new ApiError(400, 'Choose a verified active asset account');
        await requireCompetencesOpen(client, input.data.householdId, [current.movement_date.slice(0, 7), input.data.movementDate.slice(0, 7)]);
        await client.query("SELECT set_config('app.vault_terms_edit', 'on', true)");
      }
      const updated = await client.query<{ readonly status: string }>(
        `UPDATE vault_movements SET description = $3, direction = $4, amount_cents = $5,
           movement_date = $6::date, account_id = $7, updated_at = clock_timestamp()
         WHERE household_id = $1 AND id = $2 RETURNING status`,
        [input.data.householdId, id, input.data.description, input.data.direction, input.data.amountCents,
          input.data.movementDate, input.data.accountId],
      );
      const impact = await client.query<{ readonly account_impact_cents: string }>(
        `SELECT COALESCE(sum(amount_cents), 0)::text AS account_impact_cents
         FROM account_postings WHERE household_id = $1 AND source_type = 'vault_movement' AND source_id = $2`,
        [input.data.householdId, id],
      );
      return Response.json({
        id, status: updated.rows[0]?.status,
        description: input.data.description, direction: input.data.direction,
        amountCents: input.data.amountCents, movementDate: input.data.movementDate,
        accountId: input.data.accountId, accountImpactCents: Number(impact.rows[0]?.account_impact_cents ?? 0),
      });
    });
  });
}
