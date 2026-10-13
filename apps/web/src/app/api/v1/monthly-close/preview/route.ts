import { monthlyClosePreviewQuerySchema, monthlyClosePreviewResponseSchema, type MonthlyClosePreviewResponse } from '@in-cash-out/contracts/monthly-close';
import { calculateAccountBalance, type AccountPosting } from '@in-cash-out/domain/account-balance';
import type { PoolClient } from 'pg';

import { readDashboardMonthly } from '../../dashboard/monthly/route';
import { ApiError, invalidRequest, requireHouseholdRole, withApiUser } from '../../../../../server/resources';

interface AccountRow {
  readonly id: string;
  readonly name: string;
  readonly active: boolean;
  readonly deleted: boolean;
  readonly balance_class: string | null;
  readonly opening_id: string | null;
  readonly as_of_date: string | null;
  readonly opening_balance_cents: string | null;
}

interface PostingRow {
  readonly account_id: string;
  readonly effective_date: string;
  readonly amount_cents: string;
  readonly source_type: string;
}

interface OrdinaryRow {
  readonly id: string;
  readonly type: 'income' | 'expense';
  readonly description: string;
  readonly amount_cents: string;
  readonly account_id: string | null;
  readonly payment_method: MonthlyClosePreviewResponse['ordinary']['statuses']['pending']['items'][number]['paymentMethod'];
  readonly due_date: string | null;
  readonly status: 'paid' | 'cancelled' | 'planned' | 'pending';
}

function safeCents(value: string): number {
  const parsed = BigInt(value);
  if (parsed > BigInt(Number.MAX_SAFE_INTEGER) || parsed < BigInt(Number.MIN_SAFE_INTEGER)) {
    throw new ApiError(422, 'Monthly close amount is outside the supported range');
  }
  return Number(parsed);
}

async function readPreviewRows(client: PoolClient, householdId: string, competence: string) {
  const accountsResult = await client.query<AccountRow>(
    `SELECT account.id, account.name, account.active, account.deleted_at IS NOT NULL AS deleted,
            account.balance_class, opening.id AS opening_id,
            to_char(opening.as_of_date, 'YYYY-MM-DD') AS as_of_date,
            opening.balance_cents::text AS opening_balance_cents
     FROM accounts AS account
     LEFT JOIN account_opening_snapshots AS opening
       ON opening.household_id = account.household_id AND opening.account_id = account.id
     WHERE account.household_id = $1
     ORDER BY account.name, account.id`, [householdId],
  );
  const postingResult = await client.query<PostingRow>(
    `SELECT posting.account_id, to_char(posting.effective_date, 'YYYY-MM-DD') AS effective_date,
            posting.amount_cents::text, posting.source_type
     FROM account_postings AS posting
     JOIN account_opening_snapshots AS opening
       ON opening.household_id = posting.household_id AND opening.account_id = posting.account_id
      AND (posting.source_type = 'account_transfer' OR posting.effective_date > opening.as_of_date)
     WHERE posting.household_id = $1
       AND posting.effective_date < (($2 || '-01')::date + INTERVAL '1 month')
     ORDER BY posting.account_id, posting.effective_date, posting.id`, [householdId, competence],
  );
  const ordinaryResult = await client.query<OrdinaryRow>(
    `SELECT id, type, description, amount_cents::text, account_id, payment_method,
            to_char(due_date, 'YYYY-MM-DD') AS due_date, status
     FROM transactions
     WHERE household_id = $1 AND accounting_period = ($2 || '-01')::date
       AND deleted_at IS NULL AND type IN ('income', 'expense') AND status <> 'carried_over'
     ORDER BY status, due_date NULLS LAST, id`, [householdId, competence],
  );
  const budgetResult = await client.query<{ readonly limit_cents: string | null }>(
    `SELECT COALESCE((
       SELECT sum(COALESCE(adjustment.limit_cents, source.limit_cents))::text
       FROM food_budget_sources AS source
       LEFT JOIN food_budget_source_monthly_amounts AS adjustment
         ON adjustment.household_id = source.household_id
        AND adjustment.source_id = source.id
        AND adjustment.competence = ($2 || '-01')::date
       WHERE source.household_id = $1
         AND source.start_competence <= ($2 || '-01')::date
         AND (source.end_competence IS NULL OR source.end_competence >= ($2 || '-01')::date)
         AND source.deleted_at IS NULL
     ), CASE WHEN EXISTS (SELECT 1 FROM food_budget_sources AS configured WHERE configured.household_id = $1 AND configured.start_competence <= ($2 || '-01')::date)
          THEN '0' ELSE budget.limit_cents::text END) AS limit_cents
     FROM (SELECT $1::uuid AS household_id, ($2 || '-01')::date AS competence) AS scope
     LEFT JOIN food_budgets AS budget
       ON budget.household_id = scope.household_id AND budget.competence = scope.competence`, [householdId, competence],
  );

  return { accounts: accountsResult.rows, postings: postingResult.rows,
    ordinary: ordinaryResult.rows, limitCents: budgetResult.rows[0]?.limit_cents ?? null };
}

function buildAccounts(accountRows: readonly AccountRow[], postingRows: readonly PostingRow[], competence: string) {
  const postingsByAccount = new Map<string, AccountPosting[]>();
  for (const posting of postingRows) {
    const items = postingsByAccount.get(posting.account_id) ?? [];
    items.push({ effectiveDate: posting.effective_date, amountCents: safeCents(posting.amount_cents),
      includeBeforeOpening: posting.source_type === 'account_transfer' });
    postingsByAccount.set(posting.account_id, items);
  }
  const blockers: MonthlyClosePreviewResponse['blockers'][number][] = [];
  const accounts: MonthlyClosePreviewResponse['accounts'][number][] = [];
  const periodEnd = `${competence}-${new Date(Date.UTC(Number(competence.slice(0, 4)), Number(competence.slice(5, 7)), 0)).getUTCDate()}`;
  for (const row of accountRows) {
    const opening = row.opening_id === null || row.as_of_date === null || row.opening_balance_cents === null ? null
      : { id: row.opening_id, asOfDate: row.as_of_date, balanceCents: safeCents(row.opening_balance_cents) };
    let blocker: MonthlyClosePreviewResponse['accounts'][number]['blocker'] = null;
    if (row.balance_class === null) blocker = 'unclassified';
    else if (row.balance_class !== 'asset' && row.balance_class !== 'credit_card_liability') blocker = 'unsupported_class';
    else if (opening === null) blocker = 'unconfirmed';
    else if (opening.asOfDate > periodEnd) blocker = 'opening_after_period';
    if (blocker !== null) {
      const kind = {
        unclassified: 'account_unclassified', unconfirmed: 'account_unconfirmed',
        opening_after_period: 'account_opening_after_period', unsupported_class: 'account_unsupported_class',
      }[blocker];
      blockers.push({ kind, accountId: row.id } as MonthlyClosePreviewResponse['blockers'][number]);
    }
    accounts.push({ id: row.id, name: row.name, active: row.active, deleted: row.deleted, balanceClass: row.balance_class, opening,
      balanceCents: blocker === null && opening !== null
        ? calculateAccountBalance(opening, postingsByAccount.get(row.id) ?? [], competence) : null,
      blocker });
  }

  return { accounts, blockers };
}

function buildOrdinary(ordinaryRows: readonly OrdinaryRow[]) {
  const statuses: MonthlyClosePreviewResponse['ordinary']['statuses'] = {
    paid: { count: 0, items: [] }, cancelled: { count: 0, items: [] },
    planned: { count: 0, items: [] }, pending: { count: 0, items: [] },
  };
  const blockers: MonthlyClosePreviewResponse['blockers'][number][] = [];
  for (const row of ordinaryRows) {
    const item = { id: row.id, type: row.type, description: row.description,
      amountCents: safeCents(row.amount_cents), accountId: row.account_id, paymentMethod: row.payment_method, dueDate: row.due_date };
    const bucket = statuses[row.status];
    const items = [...bucket.items, item];
    statuses[row.status] = { count: items.length, items };
    if (row.status === 'planned' || row.status === 'pending') blockers.push({ kind: row.status, transactionId: row.id });
    if (row.status === 'paid' && row.account_id === null) blockers.push({ kind: 'legacy_paid_without_account', transactionId: row.id });
  }
  return { statuses, blockers };
}

export async function readMonthlyClosePreview(client: PoolClient, householdId: string, competence: string): Promise<MonthlyClosePreviewResponse> {
  const dashboard = await readDashboardMonthly(client, householdId, competence);
  const rows = await readPreviewRows(client, householdId, competence);
  const accountResult = buildAccounts(rows.accounts, rows.postings, competence);
  const ordinaryResult = buildOrdinary(rows.ordinary);
  const blockers = [...accountResult.blockers, ...ordinaryResult.blockers];
  return monthlyClosePreviewResponseSchema.parse({
    householdId, competence, canClose: blockers.length === 0, blockers,
    ordinary: { totalIncomeCents: dashboard.totalIncomeCents, totalExpenseCents: dashboard.totalExpenseCents,
      resultCents: dashboard.resultCents, statuses: ordinaryResult.statuses },
    accounts: accountResult.accounts,
    stocks: { vaultBalanceCents: dashboard.vaultBalanceCents,
      investmentBalanceCents: dashboard.investmentBalanceCents,
      loanOutstandingPrincipalCents: dashboard.loanOutstandingPrincipalCents },
    food: { limitCents: rows.limitCents === null ? null : safeCents(rows.limitCents),
      paidConsumptionCents: dashboard.foodExpenseCents, rollsOver: false },
  });
}

export async function GET(request: Request): Promise<Response> {
  return withApiUser(request, async (client, user) => {
    const parameters = new URL(request.url).searchParams;
    if ([...parameters.keys()].some((key) => parameters.getAll(key).length !== 1)) return invalidRequest();
    const input = monthlyClosePreviewQuerySchema.safeParse(Object.fromEntries(parameters));
    if (!input.success) return invalidRequest();
    const { householdId, competence } = input.data;
    await client.query('COMMIT');
    await client.query('BEGIN ISOLATION LEVEL REPEATABLE READ');
    await client.query('SET LOCAL ROLE app_authenticated');
    await client.query("SELECT set_config('request.jwt.claim.sub', $1, true)", [user.userId]);
    await requireHouseholdRole(client, householdId, false);
    try { return Response.json(await readMonthlyClosePreview(client, householdId, competence)); }
    catch (error: unknown) {
      if (error instanceof RangeError) throw new ApiError(422, 'Monthly close amount is outside the supported range');
      throw error;
    }
  });
}
