import { dashboardMonthlyQuerySchema, dashboardMonthlyResponseSchema, type DashboardMonthlyResponse } from '@in-cash-out/contracts/dashboard';
import type { PoolClient } from 'pg';
import {
  calculateDashboardMonthly,
  type DashboardFundPixAdvance,
  type DashboardFundPixRepayment,
  type DashboardTransaction,
  type DatedVaultMovement,
  type InvestmentMovement,
} from '@in-cash-out/domain/dashboard-monthly';

import { ApiError, invalidRequest, requireHouseholdRole, withApiUser } from '../../../../../server/resources';

interface TransactionRow {
  readonly type: DashboardTransaction['type'];
  readonly payment_method: NonNullable<DashboardTransaction['paymentMethod']> | null;
  readonly amount_cents: string;
  readonly competence: string;
  readonly status: DashboardTransaction['status'];
  readonly settled_at: string | null;
  readonly category_name: string | null;
}

interface VaultRow {
  readonly direction: DatedVaultMovement['direction'];
  readonly amount_cents: string;
  readonly movement_date: string;
  readonly status: DatedVaultMovement['status'];
}

interface AdvanceRow {
  readonly id: string;
  readonly principal_cents: string;
  readonly advance_date: string;
  readonly status: DashboardFundPixAdvance['status'];
}

interface RepaymentRow {
  readonly advance_id: string;
  readonly amount_cents: string;
  readonly paid_at: string;
  readonly status: DashboardFundPixRepayment['status'];
}

interface InvestmentMovementRow {
  readonly kind: InvestmentMovement['kind'];
  readonly amount_cents: string;
  readonly movement_date: string;
  readonly status: InvestmentMovement['status'];
}

function safeCents(value: string): number {
  const amount = BigInt(value);
  if (amount > BigInt(Number.MAX_SAFE_INTEGER) || amount < BigInt(Number.MIN_SAFE_INTEGER)) {
    throw new ApiError(422, 'Dashboard amount is outside the supported range');
  }
  return Number(amount);
}

export async function readDashboardMonthly(client: PoolClient, householdId: string, competence: string): Promise<DashboardMonthlyResponse> {
    const transactionResult = await client.query<TransactionRow>(
        `SELECT transaction_row.type, transaction_row.amount_cents::text,
                to_char(transaction_row.accounting_period, 'YYYY-MM') AS competence,
                transaction_row.status, transaction_row.payment_method,
                to_char(transaction_row.settled_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"') AS settled_at,
                CASE WHEN category_row.name = 'Food' AND category_row.type = 'expense'
                  THEN 'Food' ELSE NULL END AS category_name
         FROM transactions AS transaction_row
         LEFT JOIN categories AS category_row
           ON category_row.household_id = transaction_row.household_id
          AND category_row.id = transaction_row.category_id
         WHERE transaction_row.household_id = $1
           AND transaction_row.accounting_period = ($2 || '-01')::date
           AND transaction_row.deleted_at IS NULL
           AND transaction_row.type IN ('income', 'expense', 'transfer')`,
        [householdId, competence],
    );
    const vaultResult = await client.query<VaultRow>(
        `SELECT direction, amount_cents::text,
                to_char(movement_date, 'YYYY-MM-DD') AS movement_date, status
         FROM vault_movements
         WHERE household_id = $1 AND movement_date < (($2 || '-01')::date + INTERVAL '1 month')`,
        [householdId, competence],
    );
    const advanceResult = await client.query<AdvanceRow>(
        `SELECT id, principal_cents::text, to_char(advance_date, 'YYYY-MM-DD') AS advance_date, status
         FROM fund_pix_advances
         WHERE household_id = $1 AND advance_date < (($2 || '-01')::date + INTERVAL '1 month')`,
        [householdId, competence],
    );
    const repaymentResult = await client.query<RepaymentRow>(
        `SELECT repayment.advance_id, repayment.amount_cents::text,
                to_char(repayment.paid_at AT TIME ZONE 'America/Sao_Paulo', 'YYYY-MM-DD') AS paid_at,
                repayment.status
         FROM fund_pix_repayments AS repayment
         JOIN fund_pix_advances AS advance
         ON advance.household_id = repayment.household_id AND advance.id = repayment.advance_id
         WHERE advance.household_id = $1
           AND advance.advance_date < (($2 || '-01')::date + INTERVAL '1 month')
           AND repayment.paid_at < ((($2 || '-01')::date + INTERVAL '1 month') AT TIME ZONE 'America/Sao_Paulo')`,
        [householdId, competence],
    );
    const investmentMovementResult = await client.query<InvestmentMovementRow>(
      `SELECT kind, amount_cents::text, to_char(movement_date, 'YYYY-MM-DD') AS movement_date, status
       FROM investment_movements
       WHERE household_id = $1 AND movement_date < (($2 || '-01')::date + INTERVAL '1 month')`,
      [householdId, competence],
    );

    const transactions: DashboardTransaction[] = transactionResult.rows.map((row) => {
      const base = {
        type: row.type,
        ...(row.payment_method === null ? {} : { paymentMethod: row.payment_method }),
        amountCents: safeCents(row.amount_cents),
        competence: row.competence,
        ...(row.category_name === null ? {} : { categoryName: row.category_name }),
      };
      return row.status === 'paid'
        ? { ...base, status: 'paid', settledAt: row.settled_at ?? '' }
        : { ...base, status: row.status };
    });
    const vaultMovements: DatedVaultMovement[] = vaultResult.rows.map((row) => ({
      direction: row.direction,
      amountCents: safeCents(row.amount_cents),
      movementDate: row.movement_date,
      status: row.status,
    }));
    const repaymentsByAdvance = new Map<string, DashboardFundPixRepayment[]>();
    for (const row of repaymentResult.rows) {
      const repayments = repaymentsByAdvance.get(row.advance_id) ?? [];
      repayments.push({ amountCents: safeCents(row.amount_cents), paidAt: row.paid_at, status: row.status });
      repaymentsByAdvance.set(row.advance_id, repayments);
    }
    const fundPixAdvances: DashboardFundPixAdvance[] = advanceResult.rows.map((row) => ({
      principalCents: safeCents(row.principal_cents),
      advanceDate: row.advance_date,
      status: row.status,
      repayments: repaymentsByAdvance.get(row.id) ?? [],
    }));
    const investmentMovements: InvestmentMovement[] = investmentMovementResult.rows.map((row) => ({
      kind: row.kind,
      amountCents: safeCents(row.amount_cents),
      movementDate: row.movement_date,
      status: row.status,
    }));

    try {
      const metrics = calculateDashboardMonthly({
        competence, transactions, vaultMovements, fundPixAdvances,
        investmentMovements,
      });
      return dashboardMonthlyResponseSchema.parse({
        householdId, competence, ...metrics,
        investmentAvailability: 'available',
      });
    } catch (error: unknown) {
      if (error instanceof RangeError) throw new ApiError(422, 'Dashboard amount is outside the supported range');
      throw error;
    }
}

export async function GET(request: Request): Promise<Response> {
  return withApiUser(request, async (client, user) => {
    const parameters = new URL(request.url).searchParams;
    if ([...parameters.keys()].some((key) => parameters.getAll(key).length !== 1)) return invalidRequest();
    const input = dashboardMonthlyQuerySchema.safeParse(Object.fromEntries(parameters));
    if (!input.success) return invalidRequest();
    const { householdId, competence } = input.data;
    await client.query('COMMIT');
    await client.query('BEGIN ISOLATION LEVEL REPEATABLE READ');
    await client.query('SET LOCAL ROLE app_authenticated');
    await client.query("SELECT set_config('request.jwt.claim.sub', $1, true)", [user.userId]);
    await requireHouseholdRole(client, householdId, false);
    return Response.json(await readDashboardMonthly(client, householdId, competence));
  });
}
