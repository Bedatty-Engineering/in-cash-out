import { vaultMovementCreateSchema, vaultMovementListQuerySchema } from '@in-cash-out/contracts/vault';

import { ApiError, invalidRequest, readJson, requireHouseholdRole, withApiUser } from '../../../../server/resources';
import { withIdempotency } from '../../../../server/idempotency';

interface VaultRow extends Record<string, unknown> {
  readonly cursor_created_at: string;
}

function dateOnly(value: unknown): string {
  return value instanceof Date ? value.toISOString().slice(0, 10) : String(value).slice(0, 10);
}

function movementDto(row: VaultRow) {
  const completed = row['status'] === 'completed';
  const amountCents = Number(row['amount_cents']);
  return {
    id: row['id'], householdId: row['household_id'], description: row['description'],
    direction: row['direction'], amountCents, movementDate: dateOnly(row['movement_date']),
    status: row['status'], accountId: row['account_id'], accountName: row['account_name'] ?? null,
    accountImpactCents: !completed ? 0 : Number(row['account_impact_cents'] ?? 0),
    completedAt: row['completed_at'], reversedAt: row['reversed_at'], reversalReason: row['reversal_reason'],
    createdAt: row['created_at'], updatedAt: row['updated_at'],
  };
}

export async function GET(request: Request): Promise<Response> {
  return withApiUser(request, async (client) => {
    const input = vaultMovementListQuerySchema.safeParse(Object.fromEntries(new URL(request.url).searchParams));
    if (!input.success) return invalidRequest();
    await requireHouseholdRole(client, input.data.householdId, false);
    const [balance, result] = await Promise.all([
      client.query<{ readonly balance_cents: string }>(
        `SELECT COALESCE(sum(CASE WHEN direction = 'contribution' THEN amount_cents ELSE -amount_cents END), 0)::text AS balance_cents
         FROM vault_movements WHERE household_id = $1 AND status = 'completed'`,
        [input.data.householdId],
      ),
      client.query<VaultRow>(
        `SELECT movement.*, account.name AS account_name,
           COALESCE((SELECT sum(posting.amount_cents) FROM account_postings posting
             WHERE posting.household_id = movement.household_id AND posting.source_type = 'vault_movement'
               AND posting.source_id = movement.id), 0)::text AS account_impact_cents,
           to_char(movement.created_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"') AS cursor_created_at
         FROM vault_movements movement
         LEFT JOIN accounts account ON account.household_id = movement.household_id AND account.id = movement.account_id
         WHERE movement.household_id = $1
           AND ($2::timestamptz IS NULL OR (movement.created_at, movement.id) < ($2::timestamptz, $3::uuid))
         ORDER BY movement.created_at DESC, movement.id DESC LIMIT $4`,
        [input.data.householdId, input.data.cursorCreatedAt ?? null, input.data.cursorId ?? null, input.data.limit + 1],
      ),
    ]);
    const exactBalance = BigInt(balance.rows[0]?.balance_cents ?? '0');
    if (exactBalance > BigInt(Number.MAX_SAFE_INTEGER) || exactBalance < BigInt(Number.MIN_SAFE_INTEGER)) {
      throw new ApiError(422, 'Vault balance is outside the supported amount range');
    }
    const hasMore = result.rows.length > input.data.limit;
    const rows = result.rows.slice(0, input.data.limit);
    const last = rows.at(-1);
    return Response.json({
      balanceCents: Number(exactBalance),
      items: rows.map(movementDto),
      nextCursor: hasMore && last !== undefined ? { createdAt: last.cursor_created_at, id: last['id'] } : null,
    });
  });
}

export async function POST(request: Request): Promise<Response> {
  return withApiUser(request, async (client, user) => {
    const input = vaultMovementCreateSchema.safeParse(await readJson(request));
    if (!input.success || request.headers.get('idempotency-key') === null) return invalidRequest();
    await requireHouseholdRole(client, input.data.householdId, false);
    return withIdempotency(client, request, {
      actorId: user.userId, householdId: input.data.householdId,
      operation: 'create_vault_movement', payload: input.data,
    }, async () => {
      const result = await client.query<VaultRow>(
        `INSERT INTO vault_movements
          (household_id, description, direction, amount_cents, movement_date, status, account_id, completed_at)
         VALUES ($1, $2, $3, $4, $5::date, $6, $7, CASE WHEN $6 = 'completed' THEN clock_timestamp() ELSE NULL END)
         RETURNING *, created_at AS cursor_created_at`,
        [input.data.householdId, input.data.description, input.data.direction, input.data.amountCents,
          input.data.movementDate, input.data.status, input.data.accountId ?? null],
      );
      const row = result.rows[0];
      if (row === undefined) throw new Error('Vault movement insert returned no row');
      const impact = await client.query<{ readonly account_impact_cents: string }>(
        `SELECT COALESCE(sum(amount_cents), 0)::text AS account_impact_cents
         FROM account_postings WHERE household_id = $1 AND source_type = 'vault_movement' AND source_id = $2`,
        [input.data.householdId, row['id']],
      );
      return Response.json(movementDto({ ...row, account_impact_cents: impact.rows[0]?.account_impact_cents ?? '0' }), { status: 201 });
    });
  });
}
