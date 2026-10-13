import { installmentPlanCreateSchema, installmentPlanListQuerySchema } from '@in-cash-out/contracts/installment-plan';
import { allocateInstallmentAmounts, generateInstallmentDueDates } from '@in-cash-out/domain/installment';

import { invalidRequest, readJson, requireHouseholdRole, withApiUser } from '../../../../server/resources';
import { withIdempotency } from '../../../../server/idempotency';
import { requireCompetencesOpen } from '../../../../server/competence-guard';

interface InstallmentPlanRow extends Record<string, unknown> {
  readonly cursor_created_at: string;
  readonly active_amount_cents?: string | number;
}

function dateOnly(value: unknown): string | null {
  if (value === null || value === undefined) return null;
  return value instanceof Date ? value.toISOString().slice(0, 10) : String(value).slice(0, 10);
}

function listPlanDto(row: InstallmentPlanRow) {
  return {
    id: row['id'],
    householdId: row['household_id'],
    description: row['description'],
    totalAmountCents: Number(row['total_amount_cents']),
    installmentCount: Number(row['installment_count']),
    purchaseDate: dateOnly(row['purchase_date']),
    firstDueDate: dateOnly(row['first_due_date']),
    responsibleParty: row['responsible_party'],
    accountId: row['account_id'],
    categoryId: row['category_id'],
    note: row['note'],
    status: row['status'],
    paidCount: Number(row['paid_count'] ?? 0),
    activeAmountCents: Number(row['active_amount_cents'] ?? 0),
    createdAt: row['created_at'],
    updatedAt: row['updated_at'],
  };
}

export async function GET(request: Request): Promise<Response> {
  return withApiUser(request, async (client) => {
    const input = installmentPlanListQuerySchema.safeParse(Object.fromEntries(new URL(request.url).searchParams));
    if (!input.success) return invalidRequest();
    await requireHouseholdRole(client, input.data.householdId, false);
    const result = await client.query<InstallmentPlanRow>(
      `SELECT plan.*, count(transaction_row.id) FILTER (WHERE transaction_row.status = 'paid') AS paid_count,
         COALESCE(sum(transaction_row.amount_cents) FILTER (WHERE transaction_row.status <> 'cancelled'), 0) AS active_amount_cents,
         to_char(plan.created_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"') AS cursor_created_at
       FROM installment_plans plan
       LEFT JOIN installment_occurrences occurrence
         ON occurrence.household_id = plan.household_id AND occurrence.plan_id = plan.id
       LEFT JOIN transactions transaction_row
         ON transaction_row.household_id = occurrence.household_id AND transaction_row.id = occurrence.transaction_id
       WHERE plan.household_id = $1
         AND ($2::timestamptz IS NULL OR (plan.created_at, plan.id) < ($2::timestamptz, $3::uuid))
       GROUP BY plan.id
       ORDER BY plan.created_at DESC, plan.id DESC
       LIMIT $4`,
      [input.data.householdId, input.data.cursorCreatedAt ?? null, input.data.cursorId ?? null, input.data.limit + 1],
    );
    const hasMore = result.rows.length > input.data.limit;
    const rows = result.rows.slice(0, input.data.limit);
    const last = rows.at(-1);
    return Response.json({
      items: rows.map(listPlanDto),
      nextCursor: hasMore && last !== undefined ? { createdAt: last.cursor_created_at, id: last['id'] } : null,
    });
  });
}

export async function POST(request: Request): Promise<Response> {
  return withApiUser(request, async (client, user) => {
    const input = installmentPlanCreateSchema.safeParse(await readJson(request));
    if (!input.success || request.headers.get('idempotency-key') === null) return invalidRequest();
    await requireHouseholdRole(client, input.data.householdId, false);
    return withIdempotency(client, request, {
      actorId: user.userId,
      householdId: input.data.householdId,
      operation: 'create_installment_plan',
      payload: input.data,
    }, async () => {
      const dates = generateInstallmentDueDates(input.data.firstDueDate, input.data.installmentCount);
      await requireCompetencesOpen(client, input.data.householdId, dates.map((dueDate) => dueDate.slice(0, 7)));
      const planResult = await client.query<Record<string, unknown>>(
        `INSERT INTO installment_plans
          (household_id, description, total_amount_cents, installment_count, purchase_date, first_due_date,
           responsible_party, account_id, category_id, note)
         VALUES ($1, $2, $3, $4, $5::date, $6::date, $7, $8, $9, $10)
         RETURNING *`,
        [input.data.householdId, input.data.description, input.data.totalAmountCents,
          input.data.installmentCount, input.data.purchaseDate, input.data.firstDueDate,
          input.data.responsibleParty, input.data.accountId ?? null, input.data.categoryId ?? null,
          input.data.note ?? null],
      );
      const plan = planResult.rows[0];
      if (plan === undefined) throw new Error('Installment plan insert returned no row');
      const amounts = allocateInstallmentAmounts(input.data.totalAmountCents, input.data.installmentCount);
      const installments: Record<string, unknown>[] = [];
      for (const [index, dueDate] of dates.entries()) {
        const amountCents = amounts[index];
        if (amountCents === undefined) throw new Error('Installment amount allocation is incomplete');
        const installmentNumber = index + 1;
        const transactionResult = await client.query<Record<string, unknown>>(
          `INSERT INTO transactions
            (household_id, type, description, amount_cents, accounting_period, due_date, status,
             responsible_party, account_id, category_id, note)
           VALUES ($1, 'expense', $2, $3, date_trunc('month', $4::date)::date, $4::date, $5,
             $6, $7, $8, $9)
           RETURNING id, description, amount_cents, accounting_period, due_date, settled_at,
             status, responsible_party, account_id, category_id, note, created_at, updated_at`,
          [input.data.householdId, `${input.data.description} (${installmentNumber}/${input.data.installmentCount})`,
            amountCents, dueDate, input.data.initialStatus, input.data.responsibleParty,
            input.data.accountId ?? null, input.data.categoryId ?? null, input.data.note ?? null],
        );
        const transaction = transactionResult.rows[0];
        if (transaction === undefined) throw new Error('Installment transaction insert returned no row');
        const occurrenceResult = await client.query<Record<string, unknown>>(
          `INSERT INTO installment_occurrences (household_id, plan_id, installment_number, transaction_id)
           VALUES ($1, $2, $3, $4) RETURNING id, installment_number`,
          [input.data.householdId, plan['id'], installmentNumber, transaction['id']],
        );
        installments.push({
          id: occurrenceResult.rows[0]?.['id'],
          transactionId: transaction['id'],
          installmentNumber,
          amountCents,
          dueDate,
          accountingPeriod: dateOnly(transaction['accounting_period'])?.slice(0, 7),
          status: transaction['status'],
          description: transaction['description'],
          settledAt: transaction['settled_at'],
          createdAt: transaction['created_at'],
          updatedAt: transaction['updated_at'],
        });
      }
      return Response.json({
        id: plan['id'],
        householdId: plan['household_id'],
        description: plan['description'],
        totalAmountCents: Number(plan['total_amount_cents']),
        installmentCount: Number(plan['installment_count']),
        purchaseDate: dateOnly(plan['purchase_date']),
        firstDueDate: dateOnly(plan['first_due_date']),
        responsibleParty: plan['responsible_party'],
        accountId: plan['account_id'],
        categoryId: plan['category_id'],
        note: plan['note'],
        status: plan['status'],
        installments,
      }, { status: 201 });
    });
  });
}
