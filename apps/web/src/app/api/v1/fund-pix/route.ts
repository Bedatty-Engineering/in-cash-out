import { fundPixAdvanceCreateSchema, fundPixListQuerySchema } from '@in-cash-out/contracts/fund-pix';
import { calculateFundPixReceivable } from '@in-cash-out/domain/fund-pix';

import { ApiError, invalidRequest, readJson, requireHouseholdRole, withApiUser } from '../../../../server/resources';
import { withIdempotency } from '../../../../server/idempotency';

interface FundPixRow extends Record<string, unknown> {
  readonly cursor_created_at: string;
}

function dateOnly(value: unknown): string | null {
  if (value === null || value === undefined) return null;
  return value instanceof Date ? value.toISOString().slice(0, 10) : String(value).slice(0, 10);
}

function safeCents(value: unknown): number {
  const cents = BigInt(String(value));
  if (cents > BigInt(Number.MAX_SAFE_INTEGER) || cents < BigInt(Number.MIN_SAFE_INTEGER)) {
    throw new ApiError(422, 'Loan amount is outside the supported range');
  }
  return Number(cents);
}

function brazilToday(): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo' }).format(new Date());
}

function dto(row: Record<string, unknown>) {
  const status = String(row['status']);
  const principalCents = safeCents(row['principal_cents']);
  const repayments = Array.isArray(row['repayments']) ? row['repayments'] as readonly Record<string, unknown>[] : [];
  const receivable = calculateFundPixReceivable({
    principalCents, dueDate: dateOnly(row['due_date']), asOfDate: brazilToday(),
    cancelled: status === 'cancelled',
    repayments: repayments.map((repayment) => ({ amountCents: safeCents(repayment['amount_cents']), status: String(repayment['status']) as 'paid' | 'reversed' })),
  });
  const outstandingCents = receivable.outstandingCents;
  const derivedStatus = receivable.status;
  return {
    id: row['id'], householdId: row['household_id'], description: row['description'],
    counterpartyName: row['counterparty_name'], principalCents, outstandingCents,
    advanceDate: dateOnly(row['advance_date']) ?? '', dueDate: dateOnly(row['due_date']),
    status: derivedStatus, sourceAccountId: row['source_account_id'], sourceAccountName: row['source_account_name'] ?? null,
    accountImpactCents: row['account_impact_cents'] === undefined
      ? (status === 'cancelled' ? 0 : -principalCents)
      : safeCents(row['account_impact_cents']),
    cancelledAt: row['cancelled_at'] ?? null, cancellationReason: row['cancellation_reason'] ?? null,
    repayments: repayments.map((repayment) => {
      const amountCents = safeCents(repayment['amount_cents']);
      const repaymentStatus = String(repayment['status']);
      return {
        id: repayment['id'], amountCents, paidAt: repayment['paid_at'],
        destinationAccountId: repayment['destination_account_id'], destinationAccountName: repayment['destination_account_name'] ?? null,
        status: repaymentStatus,
        accountImpactCents: repayment['account_impact_cents'] === undefined
          ? (repaymentStatus === 'paid' && status !== 'cancelled' ? amountCents : 0)
          : safeCents(repayment['account_impact_cents']),
        reversedAt: repayment['reversed_at'] ?? null, reversalReason: repayment['reversal_reason'] ?? null,
      };
    }),
    createdAt: row['created_at'], updatedAt: row['updated_at'],
  };
}

const listSql = `SELECT advance.*, source.name AS source_account_name,
    COALESCE((SELECT sum(posting.amount_cents) FROM account_postings posting
      WHERE posting.household_id = advance.household_id AND posting.source_type = 'fund_pix_advance'
        AND posting.source_id = advance.id), 0)::text AS account_impact_cents,
    COALESCE((SELECT sum(repayment.amount_cents) FROM fund_pix_repayments repayment
      WHERE repayment.household_id = advance.household_id AND repayment.advance_id = advance.id AND repayment.status = 'paid'), 0)::text AS repaid_cents,
    COALESCE((SELECT jsonb_agg(jsonb_build_object(
      'id', repayment.id, 'amount_cents', repayment.amount_cents,
      'paid_at', to_char(repayment.paid_at AT TIME ZONE 'America/Sao_Paulo', 'YYYY-MM-DD'),
      'destination_account_id', repayment.destination_account_id, 'destination_account_name', destination.name,
      'account_impact_cents', COALESCE((SELECT sum(posting.amount_cents) FROM account_postings posting
        WHERE posting.household_id = repayment.household_id AND posting.source_type = 'fund_pix_repayment'
          AND posting.source_id = repayment.id), 0)::text,
      'status', repayment.status, 'reversed_at', repayment.reversed_at, 'reversal_reason', repayment.reversal_reason
    ) ORDER BY repayment.paid_at DESC, repayment.id DESC) FROM fund_pix_repayments repayment
      LEFT JOIN accounts destination ON destination.household_id = repayment.household_id AND destination.id = repayment.destination_account_id
      WHERE repayment.household_id = advance.household_id AND repayment.advance_id = advance.id), '[]'::jsonb) AS repayments,
    to_char(advance.created_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"') AS cursor_created_at
  FROM fund_pix_advances advance
  LEFT JOIN accounts source ON source.household_id = advance.household_id AND source.id = advance.source_account_id
  WHERE advance.household_id = $1
    AND ($2::timestamptz IS NULL OR (advance.created_at, advance.id) < ($2::timestamptz, $3::uuid))`;

export async function GET(request: Request): Promise<Response> {
  return withApiUser(request, async (client) => {
    const input = fundPixListQuerySchema.safeParse(Object.fromEntries(new URL(request.url).searchParams));
    if (!input.success) return invalidRequest();
    await requireHouseholdRole(client, input.data.householdId, false);
    const [total, result] = await Promise.all([
      client.query<{ readonly outstanding_cents: string }>(
        `SELECT COALESCE(sum(advance.principal_cents - COALESCE((SELECT sum(repayment.amount_cents)
           FROM fund_pix_repayments repayment WHERE repayment.household_id = advance.household_id
             AND repayment.advance_id = advance.id AND repayment.status = 'paid'), 0)), 0)::text AS outstanding_cents
         FROM fund_pix_advances advance WHERE advance.household_id = $1 AND advance.status <> 'cancelled'`,
        [input.data.householdId],
      ),
      client.query<FundPixRow>(`${listSql} ORDER BY advance.created_at DESC, advance.id DESC LIMIT $4`,
        [input.data.householdId, input.data.cursorCreatedAt ?? null, input.data.cursorId ?? null, input.data.limit + 1]),
    ]);
    const totalOutstandingCents = safeCents(total.rows[0]?.outstanding_cents ?? '0');
    const hasMore = result.rows.length > input.data.limit;
    const rows = result.rows.slice(0, input.data.limit);
    const last = rows.at(-1);
    return Response.json({
      totalOutstandingCents, items: rows.map(dto),
      nextCursor: hasMore && last !== undefined ? { createdAt: last.cursor_created_at, id: last['id'] } : null,
    });
  });
}

export async function POST(request: Request): Promise<Response> {
  return withApiUser(request, async (client, user) => {
    const input = fundPixAdvanceCreateSchema.safeParse(await readJson(request));
    if (!input.success || request.headers.get('idempotency-key') === null) return invalidRequest();
    await requireHouseholdRole(client, input.data.householdId, false);
    return withIdempotency(client, request, {
      actorId: user.userId, householdId: input.data.householdId,
      operation: 'create_fund_pix_advance', payload: input.data,
    }, async () => {
      const result = await client.query<FundPixRow>(
        `INSERT INTO fund_pix_advances
          (household_id, description, counterparty_name, principal_cents, advance_date, due_date, source_account_id, status)
         SELECT $1, $2, $3, $4, $5::date, $6::date, account.id, 'open'
         FROM accounts account
         WHERE account.household_id = $1 AND account.id = $7 AND account.active = true AND account.deleted_at IS NULL
           AND account.balance_class = 'asset'
         RETURNING *, created_at AS cursor_created_at`,
        [input.data.householdId, input.data.description, input.data.counterpartyName, input.data.principalCents,
          input.data.advanceDate, input.data.dueDate, input.data.sourceAccountId],
      );
      const row = result.rows[0];
      if (row === undefined) throw new ApiError(400, 'Choose an active asset account');
      const impact = await client.query<{ readonly account_impact_cents: string }>(
        `SELECT COALESCE(sum(amount_cents), 0)::text AS account_impact_cents FROM account_postings
         WHERE household_id = $1 AND source_type = 'fund_pix_advance' AND source_id = $2`,
        [input.data.householdId, row['id']],
      );
      return Response.json(dto({ ...row, account_impact_cents: impact.rows[0]?.account_impact_cents ?? '0', outstanding_cents: row['principal_cents'], repayments: [] }), { status: 201 });
    });
  });
}
