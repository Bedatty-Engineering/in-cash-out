import { transactionCreateSchema, transactionListQuerySchema } from '@in-cash-out/contracts/transaction';

import { invalidRequest, readJson, requireHouseholdRole, withApiUser } from '../../../../server/resources';
import { withIdempotency } from '../../../../server/idempotency';
import { requireCompetencesOpen } from '../../../../server/competence-guard';

function dateOnly(value: unknown): string | null {
  if (value === null || value === undefined) return null;
  return value instanceof Date ? value.toISOString().slice(0, 10) : String(value).slice(0, 10);
}

export function transactionDto(row: Record<string, unknown>) {
  const dueDate = dateOnly(row['due_date']);
  return {
    accountId: row['account_id'],
    amountCents: Number(row['amount_cents']),
    categoryId: row['category_id'],
    competence: dateOnly(row['accounting_period'])?.slice(0, 7),
    createdAt: row['created_at'],
    description: row['description'],
    dueDate,
    id: row['id'],
    note: row['note'],
    responsibleParty: row['responsible_party'],
    settledAt: row['settled_at'],
    status: row['status'],
    type: row['type'],
    paymentMethod: row['payment_method'],
    source: row['source'] ?? 'manual',
    updatedAt: row['updated_at'],
  };
}

const transactionColumns = `id, type, description, amount_cents, accounting_period, due_date, settled_at,
  status, responsible_party, account_id, category_id, payment_method, note, created_at, updated_at`;
export const transactionSource = `CASE
  WHEN EXISTS (SELECT 1 FROM recurrence_occurrences ro WHERE ro.household_id = transactions.household_id AND ro.transaction_id = transactions.id) THEN 'recurrence'
  WHEN EXISTS (SELECT 1 FROM installment_occurrences io WHERE io.household_id = transactions.household_id AND io.transaction_id = transactions.id) THEN 'installment'
  WHEN EXISTS (SELECT 1 FROM income_source_monthly_credits credit WHERE credit.household_id = transactions.household_id AND credit.transaction_id = transactions.id) THEN 'income'
  ELSE 'manual' END AS source`;

export async function GET(request: Request): Promise<Response> {
  return withApiUser(request, async (client) => {
    const input = transactionListQuerySchema.safeParse(Object.fromEntries(new URL(request.url).searchParams));
    if (!input.success) return invalidRequest();
    await requireHouseholdRole(client, input.data.householdId, false);
    const values: unknown[] = [input.data.householdId];
    const conditions = [
      'household_id = $1',
      'deleted_at IS NULL',
      `NOT EXISTS (
        SELECT 1 FROM income_source_monthly_credits credit
        WHERE credit.household_id = transactions.household_id AND credit.transaction_id = transactions.id
      )`,
    ];
    const filters: readonly [keyof typeof input.data, string, (value: unknown) => string][] = [
      ['competence', 'accounting_period', (value) => `${String(value)}-01`],
      ['responsibleParty', 'responsible_party', String],
      ['accountId', 'account_id', String],
      ['categoryId', 'category_id', String],
      ['type', 'type', String],
      ['paymentMethod', 'payment_method', String],
    ];
    for (const [field, column, serialize] of filters) {
      const value = input.data[field];
      if (value !== undefined) {
        values.push(serialize(value));
        conditions.push(`${column} = $${values.length}`);
      }
    }
    if (input.data.status !== undefined) {
      values.push(input.data.status);
      conditions.push(`status = $${values.length}`);
    }
    values.push(input.data.limit, input.data.offset);
    const result = await client.query<Record<string, unknown>>(
      `SELECT ${transactionColumns}, ${transactionSource}, SUM(amount_cents) OVER () AS filtered_total_amount_cents
       FROM transactions WHERE ${conditions.join(' AND ')}
       ORDER BY accounting_period DESC, due_date ASC NULLS LAST, id ASC
       LIMIT $${values.length - 1} OFFSET $${values.length}`,
      values,
    );
    const totalAmountCents = String(result.rows[0]?.['filtered_total_amount_cents'] ?? 0);
    return Response.json(result.rows.map(transactionDto), { headers: { 'X-Total-Amount-Cents': totalAmountCents } });
  });
}

export async function POST(request: Request): Promise<Response> {
  return withApiUser(request, async (client, user) => {
    const raw = await readJson(request);
    const input = transactionCreateSchema.safeParse(raw);
    if (!input.success) return invalidRequest();
    await requireHouseholdRole(client, input.data.householdId, false);
    return withIdempotency(client, request, {
      actorId: user.userId,
      householdId: input.data.householdId,
      operation: 'create_transaction',
      payload: input.data,
    }, async () => {
      await requireCompetencesOpen(client, input.data.householdId, [input.data.competence]);
      const result = await client.query<Record<string, unknown>>(
        `INSERT INTO transactions
          (household_id, type, description, amount_cents, accounting_period, due_date, settled_at,
           status, responsible_party, account_id, category_id, payment_method, note)
         VALUES ($1, $2, $3, $4, ($5 || '-01')::date, $6::date, $7::timestamptz, $8, $9, $10, $11, $12, $13)
         RETURNING ${transactionColumns}`,
        [input.data.householdId, input.data.type, input.data.description, input.data.amountCents,
          input.data.competence, input.data.dueDate ?? null, input.data.settledAt ?? null, input.data.status,
          input.data.responsibleParty, input.data.accountId ?? null, input.data.categoryId ?? null,
          input.data.paymentMethod ?? null, input.data.note ?? null],
      );
      return Response.json(transactionDto(result.rows[0] ?? {}), { status: 201 });
    });
  });
}
