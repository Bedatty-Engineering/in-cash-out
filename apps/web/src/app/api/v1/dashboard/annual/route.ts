import { dashboardAnnualQuerySchema, dashboardAnnualResponseSchema } from '@in-cash-out/contracts/dashboard';
import { calculateAnnualInvestmentBalances, calculateDashboardAnnual } from '@in-cash-out/domain/dashboard-annual';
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

export async function GET(request: Request): Promise<Response> {
  return withApiUser(request, async (client, user) => {
    const parameters = new URL(request.url).searchParams;
    if ([...parameters.keys()].some((key) => parameters.getAll(key).length !== 1)) return invalidRequest();
    const input = dashboardAnnualQuerySchema.safeParse(Object.fromEntries(parameters));
    if (!input.success) return invalidRequest();
    const { householdId, year, responsibleParty, accountId, categoryId } = input.data;
    // Start the dashboard data reads in one repeatable snapshot after the shared auth context is established.
    await client.query('COMMIT');
    await client.query('BEGIN ISOLATION LEVEL REPEATABLE READ');
    await client.query('SET LOCAL ROLE app_authenticated');
    await client.query("SELECT set_config('request.jwt.claim.sub', $1, true)", [user.userId]);
    await requireHouseholdRole(client, householdId, false);

    for (const [table, id] of [['accounts', accountId], ['categories', categoryId]] as const) {
      if (id === undefined) continue;
      const owned = await client.query<{ readonly id: string }>(
        `SELECT id FROM ${table} WHERE household_id = $1 AND id = $2 AND deleted_at IS NULL`,
        [householdId, id],
      );
      if (owned.rowCount !== 1) throw new ApiError(404, 'Dashboard filter not found');
    }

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
         AND transaction_row.accounting_period >= ($2 || '-01-01')::date
         AND transaction_row.accounting_period < (($2 || '-01-01')::date + INTERVAL '1 year')
         AND transaction_row.deleted_at IS NULL
         AND transaction_row.type IN ('income', 'expense', 'transfer')
         AND ($3::text IS NULL OR transaction_row.responsible_party = $3)
         AND ($4::uuid IS NULL OR transaction_row.account_id = $4)
         AND ($5::uuid IS NULL OR transaction_row.category_id = $5)`,
      [householdId, year, responsibleParty ?? null, accountId ?? null, categoryId ?? null],
    );
    const vaultResult = await client.query<VaultRow>(
      `SELECT direction, amount_cents::text,
              to_char(movement_date, 'YYYY-MM-DD') AS movement_date, status
       FROM vault_movements
       WHERE household_id = $1 AND movement_date < (($2 || '-01-01')::date + INTERVAL '1 year')`,
      [householdId, year],
    );
    const advanceResult = await client.query<AdvanceRow>(
      `SELECT id, principal_cents::text, to_char(advance_date, 'YYYY-MM-DD') AS advance_date, status
       FROM fund_pix_advances
       WHERE household_id = $1 AND advance_date < (($2 || '-01-01')::date + INTERVAL '1 year')`,
      [householdId, year],
    );
    const repaymentResult = await client.query<RepaymentRow>(
      `SELECT repayment.advance_id, repayment.amount_cents::text,
              to_char(repayment.paid_at AT TIME ZONE 'America/Sao_Paulo', 'YYYY-MM-DD') AS paid_at,
              repayment.status
       FROM fund_pix_repayments AS repayment
       JOIN fund_pix_advances AS advance
         ON advance.household_id = repayment.household_id AND advance.id = repayment.advance_id
         WHERE advance.household_id = $1
           AND advance.advance_date < (($2 || '-01-01')::date + INTERVAL '1 year')
           AND repayment.paid_at < ((($2 || '-01-01')::date + INTERVAL '1 year') AT TIME ZONE 'America/Sao_Paulo')`,
      [householdId, year],
    );
    const investmentMovementResult = await client.query<InvestmentMovementRow>(
      `SELECT kind, amount_cents::text, to_char(movement_date, 'YYYY-MM-DD') AS movement_date, status
       FROM investment_movements
       WHERE household_id = $1 AND movement_date < (($2 || '-01-01')::date + INTERVAL '1 year')`,
      [householdId, year],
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
      const transactionsByCompetence = new Map<string, DashboardTransaction[]>();
      for (const transaction of transactions) {
        const monthTransactions = transactionsByCompetence.get(transaction.competence) ?? [];
        monthTransactions.push(transaction);
        transactionsByCompetence.set(transaction.competence, monthTransactions);
      }
      const months = Array.from({ length: 12 }, (_, index) => {
        const competence = `${year}-${String(index + 1).padStart(2, '0')}`;
        const monthly = calculateDashboardMonthly({
          competence,
          transactions: transactionsByCompetence.get(competence) ?? [],
          vaultMovements: [], fundPixAdvances: [], investmentMovements: [],
        });
        return {
          competence,
          totalIncomeCents: monthly.totalIncomeCents,
          totalExpenseCents: monthly.totalExpenseCents,
          resultCents: monthly.resultCents,
          foodExpenseCents: monthly.foodExpenseCents,
          nonFoodExpenseCents: monthly.nonFoodExpenseCents,
          pixOutflowCents: monthly.pixOutflowCents,
          forecast: monthly.forecast,
        };
      });
      const investmentBalanceByCompetence = calculateAnnualInvestmentBalances(
        year, undefined, investmentMovements,
      );
      const december = calculateDashboardMonthly({
        competence: `${year}-12`, transactions: [], vaultMovements, fundPixAdvances, investmentMovements: [],
      });
      const investmentBalanceCents = investmentBalanceByCompetence[11]?.balanceCents ?? null;
      const annual = calculateDashboardAnnual(year, months, {
        vaultBalanceCents: december.vaultBalanceCents,
        loanOutstandingPrincipalCents: december.loanOutstandingPrincipalCents,
        investmentBalanceCents,
      });
      return Response.json(dashboardAnnualResponseSchema.parse({
        householdId, year,
        filters: {
          responsibleParty: responsibleParty ?? null,
          accountId: accountId ?? null,
          categoryId: categoryId ?? null,
        },
        balanceScope: 'consolidated_unfiltered',
        months: annual.months,
        investmentBalanceByCompetence,
        flows: annual.flows,
        forecast: annual.forecast,
        yearEndBalances: annual.yearEndBalances,
        investmentAvailability: 'available',
      }));
    } catch (error: unknown) {
      if (error instanceof RangeError) throw new ApiError(422, 'Dashboard amount is outside the supported range');
      throw error;
    }
  });
}
