import { createHmac, randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';

import { Client } from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { GET as listAccounts, POST as createAccount } from '../../src/app/api/v1/accounts/route.js';
import { DELETE as deleteAccount, PATCH as updateAccount } from '../../src/app/api/v1/accounts/[id]/route.js';
import { POST as confirmAccountOpening } from '../../src/app/api/v1/accounts/[id]/opening/route.js';
import { GET as listManualAccountMovements, POST as createManualAccountMovement } from '../../src/app/api/v1/accounts/[id]/manual-movements/route.js';
import { POST as reverseManualAccountMovement } from '../../src/app/api/v1/accounts/[id]/manual-movements/[movementId]/reverse/route.js';
import { GET as listAccountTransfers, POST as createAccountTransfer } from '../../src/app/api/v1/account-transfers/route.js';
import { PATCH as updateAccountTransfer } from '../../src/app/api/v1/account-transfers/[id]/route.js';
import { GET as getAccountTransferAudit } from '../../src/app/api/v1/account-transfers/[id]/audit/route.js';
import { POST as settleAccountTransfer } from '../../src/app/api/v1/account-transfers/[id]/settle/route.js';
import { POST as reverseAccountTransfer } from '../../src/app/api/v1/account-transfers/[id]/reverse/route.js';
import { GET as listCategories, POST as createCategory } from '../../src/app/api/v1/categories/route.js';
import { DELETE as deleteCategory, PATCH as updateCategory } from '../../src/app/api/v1/categories/[id]/route.js';
import { GET as listIncomeSources, POST as createIncomeSource } from '../../src/app/api/v1/income-sources/route.js';
import { DELETE as deleteIncomeSource, PATCH as updateIncomeSource } from '../../src/app/api/v1/income-sources/[id]/route.js';
import { GET as getOpenApi } from '../../src/app/api/v1/openapi.json/route.js';
import { GET as listTransactions, POST as createTransaction } from '../../src/app/api/v1/transactions/route.js';
import { GET as getFoodBudget, PUT as saveFoodBudget } from '../../src/app/api/v1/food-budget/route.js';
import { POST as createFoodBudgetSource } from '../../src/app/api/v1/food-budget/sources/route.js';
import { DELETE as deleteFoodBudgetSource, PATCH as updateFoodBudgetSource } from '../../src/app/api/v1/food-budget/sources/[id]/route.js';
import { PUT as saveFoodBudgetSourceMonthlyAmount } from '../../src/app/api/v1/food-budget/sources/[id]/monthly-amount/route.js';
import { GET as getMonthlyDashboard } from '../../src/app/api/v1/dashboard/monthly/route.js';
import { GET as getMonthlyClosePreview } from '../../src/app/api/v1/monthly-close/preview/route.js';
import { POST as decideMonthlyCloseItem } from '../../src/app/api/v1/monthly-close/decisions/route.js';
import { POST as closeMonthlyPeriod } from '../../src/app/api/v1/monthly-close/close/route.js';
import { POST as reopenMonthlyPeriod } from '../../src/app/api/v1/monthly-close/reopen/route.js';
import { GET as listMonthlyCloseRevisions } from '../../src/app/api/v1/monthly-close/revisions/route.js';
import { GET as getAnnualDashboard } from '../../src/app/api/v1/dashboard/annual/route.js';
import { GET as listInstallmentPlans, POST as createInstallmentPlan } from '../../src/app/api/v1/installment-plans/route.js';
import { DELETE as deleteInstallmentPlan, GET as getInstallmentPlan, PATCH as updateInstallmentPlan } from '../../src/app/api/v1/installment-plans/[id]/route.js';
import { GET as getInstallmentPlanAudit } from '../../src/app/api/v1/installment-plans/[id]/audit/route.js';
import { PATCH as updateInstallmentOccurrence } from '../../src/app/api/v1/installment-plans/[id]/installments/[occurrenceId]/route.js';
import { POST as cancelInstallmentPlan } from '../../src/app/api/v1/installment-plans/[id]/cancel/route.js';
import { GET as listVault, POST as createVaultMovement } from '../../src/app/api/v1/vault/route.js';
import { PATCH as updateVaultMovement } from '../../src/app/api/v1/vault/movements/[id]/route.js';
import { POST as completeVaultMovement } from '../../src/app/api/v1/vault/movements/[id]/complete/route.js';
import { POST as cancelVaultMovement } from '../../src/app/api/v1/vault/movements/[id]/cancel/route.js';
import { POST as reverseVaultMovement } from '../../src/app/api/v1/vault/movements/[id]/reverse/route.js';
import { GET as getVaultMovementAudit } from '../../src/app/api/v1/vault/movements/[id]/audit/route.js';
import { POST as permanentlyRemoveVaultMovement } from '../../src/app/api/v1/vault/movements/[id]/remove/route.js';
import { GET as listFundPix, POST as createFundPix } from '../../src/app/api/v1/fund-pix/route.js';
import { PATCH as updateFundPix } from '../../src/app/api/v1/fund-pix/[id]/route.js';
import { POST as removeFundPix } from '../../src/app/api/v1/fund-pix/[id]/remove/route.js';
import { POST as repayFundPix } from '../../src/app/api/v1/fund-pix/[id]/repayments/route.js';
import { POST as reverseFundPixRepayment } from '../../src/app/api/v1/fund-pix/[id]/repayments/[repaymentId]/reverse/route.js';
import { POST as cancelFundPix } from '../../src/app/api/v1/fund-pix/[id]/cancel/route.js';
import { GET as getFundPixAudit } from '../../src/app/api/v1/fund-pix/[id]/audit/route.js';
import { GET as listInvestments } from '../../src/app/api/v1/investments/route.js';
import { POST as createInvestmentOpening } from '../../src/app/api/v1/investments/opening/route.js';
import { POST as createInvestmentMovement } from '../../src/app/api/v1/investments/movements/route.js';
import { POST as reverseInvestmentMovement } from '../../src/app/api/v1/investments/movements/[id]/reverse/route.js';
import { POST as completeInvestmentMovement } from '../../src/app/api/v1/investments/movements/[id]/complete/route.js';
import { POST as permanentlyRemoveInvestmentMovement } from '../../src/app/api/v1/investments/movements/[id]/remove/route.js';
import { GET as getInvestmentMovementAudit } from '../../src/app/api/v1/investments/movements/[id]/audit/route.js';
import { GET as listRecurrences, POST as createRecurrence } from '../../src/app/api/v1/recurrences/route.js';
import { PATCH as updateRecurrence } from '../../src/app/api/v1/recurrences/[id]/route.js';
import { GET as listRecurrenceOccurrences } from '../../src/app/api/v1/recurrences/[id]/occurrences/route.js';
import { GET as listOccurrenceAudit } from '../../src/app/api/v1/recurrences/[id]/occurrences/[occurrenceId]/audit/route.js';
import { DELETE as deleteTransaction, PATCH as updateTransaction } from '../../src/app/api/v1/transactions/[id]/route.js';
import { POST as cancelTransaction } from '../../src/app/api/v1/transactions/[id]/cancel/route.js';
import { POST as settleTransaction } from '../../src/app/api/v1/transactions/[id]/settle/route.js';
import { POST as undoTransactionSettlement } from '../../src/app/api/v1/transactions/[id]/unsettle/route.js';
import { POST as confirmTransaction } from '../../src/app/api/v1/transactions/[id]/confirm/route.js';
import { GET as getSession } from '../../src/app/api/auth/session/route.js';
import { runMigrations } from '../../../../packages/database/src/migrate.js';

const databaseUrl = process.env['DATABASE_URL'];
const jwtSecret = process.env['GOTRUE_JWT_SECRET'];
const apiExternalUrl = process.env['API_EXTERNAL_URL'];
if (databaseUrl === undefined || jwtSecret === undefined || apiExternalUrl === undefined) {
  throw new Error('Database and local authentication configuration are required for API integration tests');
}

const databaseName = `web_resources_${randomUUID().replaceAll('-', '')}`;
const testUrl = new URL(databaseUrl);
testUrl.pathname = `/${databaseName}`;
const runtimeUrl = new URL(testUrl);
runtimeUrl.username = 'app_runtime';
runtimeUrl.password = 'local-only-app-password';
process.env['APP_DATABASE_URL'] = runtimeUrl.toString();

function quoteIdentifier(identifier: string): string {
  return `"${identifier.replaceAll('"', '""')}"`;
}

function bearer(userId: string): string {
  const header = Buffer.from(JSON.stringify({ alg: 'HS256', typ: 'JWT' })).toString('base64url');
  const payload = Buffer.from(JSON.stringify({
    aud: 'authenticated',
    exp: Math.floor(Date.now() / 1_000) + 60,
    iss: `${apiExternalUrl.replace(/\/$/, '')}/auth/v1`,
    role: 'authenticated',
    sub: userId,
  })).toString('base64url');
  const message = `${header}.${payload}`;
  const signature = createHmac('sha256', jwtSecret).update(message).digest('base64url');
  return `Bearer ${message}.${signature}`;
}

function apiRequest(path: string, userId?: string, init: RequestInit = {}): Request {
  const headers = new Headers(init.headers);
  if (userId !== undefined) headers.set('authorization', bearer(userId));
  if (init.body !== undefined) headers.set('content-type', 'application/json');
  return new Request(`http://localhost${path}`, { ...init, headers });
}

function brazilToday(): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo' }).format(new Date());
}

function nextDate(date: string): string {
  const next = new Date(`${date}T00:00:00.000Z`);
  next.setUTCDate(next.getUTCDate() + 1);
  return next.toISOString().slice(0, 10);
}

function previousDate(date: string): string {
  const previous = new Date(`${date}T00:00:00.000Z`);
  previous.setUTCDate(previous.getUTCDate() - 1);
  return previous.toISOString().slice(0, 10);
}

const admin = new Client({ connectionString: databaseUrl });
const setup = new Client({ connectionString: testUrl.toString() });
const runtime = new Client({ connectionString: runtimeUrl.toString() });

async function asMember<T>(userId: string, operation: () => Promise<T>): Promise<T> {
  await runtime.query('BEGIN');
  try {
    await runtime.query('SET LOCAL ROLE app_authenticated');
    await runtime.query("SELECT set_config('request.jwt.claim.sub', $1, true)", [userId]);
    const result = await operation();
    await runtime.query('COMMIT');
    return result;
  } catch (error: unknown) {
    await runtime.query('ROLLBACK');
    throw error;
  }
}

async function createVerifiedAssetAccount(householdId: string, openingDate = '2020-01-01'): Promise<string> {
  const account = await setup.query<{ readonly id: string }>(
    "INSERT INTO accounts (household_id, name, type, balance_class) VALUES ($1, 'Synthetic asset account', 'checking', 'asset') RETURNING id",
    [householdId],
  );
  const accountId = account.rows[0]!.id;
  await setup.query(
    'INSERT INTO account_opening_snapshots (household_id, account_id, balance_cents, as_of_date, actor_user_id) VALUES ($1, $2, 0, $3::date, $4)',
    [householdId, accountId, openingDate, randomUUID()],
  );
  return accountId;
}

async function confirmFixtureAssetAccount(householdId: string, accountId: string): Promise<void> {
  await setup.query("UPDATE accounts SET balance_class = 'asset' WHERE household_id = $1 AND id = $2", [householdId, accountId]);
  await setup.query(
    "INSERT INTO account_opening_snapshots (household_id, account_id, balance_cents, as_of_date, actor_user_id) VALUES ($1, $2, 0, DATE '2020-01-01', $3)",
    [householdId, accountId, randomUUID()],
  );
}

beforeAll(async () => {
  await admin.connect();
  await admin.query(`CREATE DATABASE ${quoteIdentifier(databaseName)}`);
  await runMigrations({
    databaseUrl: testUrl.toString(),
    migrationsDirectory: new URL('../../../../packages/database/migrations/', import.meta.url).pathname,
  });
  await setup.connect();
  await runtime.connect();
});

describe('paired account transfer API', () => {
  it('edits a paid transfer and revisions its paired account postings', async () => {
    const householdId = randomUUID();
    const userId = randomUUID();
    await setup.query('INSERT INTO households (id, name) VALUES ($1, $2)', [householdId, 'Synthetic transfer edit household']);
    await setup.query("INSERT INTO household_members (household_id, user_id, role) VALUES ($1, $2, 'member')", [householdId, userId]);
    const sourceAccountId = await createVerifiedAssetAccount(householdId);
    const destinationAccountId = await createVerifiedAssetAccount(householdId);
    const created = await createAccountTransfer(apiRequest('/api/v1/account-transfers', userId, {
      method: 'POST', headers: { 'idempotency-key': 'create-editable-transfer' },
      body: JSON.stringify({ householdId, kind: 'asset_transfer', status: 'paid', description: 'Original transfer', amountCents: 250,
        competence: '2026-02-01', effectiveDate: '2026-02-15', sourceAccountId, destinationAccountId }),
    }));
    const createdBody = await created.json() as { readonly id: string };
    const edited = await updateAccountTransfer(apiRequest(`/api/v1/account-transfers/${createdBody.id}?householdId=${householdId}`, userId, {
      method: 'PATCH', headers: { 'idempotency-key': 'edit-transfer-amount' },
      body: JSON.stringify({ kind: 'asset_transfer', description: 'Corrected transfer', amountCents: 500,
        competence: '2026-02-01', effectiveDate: '2026-02-20', sourceAccountId, destinationAccountId }),
    }), { params: Promise.resolve({ id: createdBody.id }) });
    expect(edited.status).toBe(200);
    expect(await edited.json()).toMatchObject({ id: createdBody.id, description: 'Corrected transfer', amountCents: 500 });
    const postings = await setup.query<{ readonly amount_cents: string }>(
      `SELECT posting.amount_cents::text FROM account_postings AS posting
       WHERE posting.source_type = 'account_transfer' AND posting.source_id = $1
         AND posting.reversal_of IS NULL
         AND NOT EXISTS (SELECT 1 FROM account_postings AS reversal WHERE reversal.reversal_of = posting.id)`, [createdBody.id],
    );
    expect(postings.rows.map(({ amount_cents }) => amount_cents).sort()).toEqual(['-500', '500']);
    const audit = await getAccountTransferAudit(
      apiRequest(`/api/v1/account-transfers/${createdBody.id}/audit?householdId=${householdId}`, userId),
      { params: Promise.resolve({ id: createdBody.id }) },
    );
    expect(audit.status).toBe(200);
    expect(await audit.json()).toMatchObject({ items: [{ entityType: 'account_transfers', action: 'INSERT' }, { entityType: 'account_transfers', action: 'UPDATE' }], nextCursor: null });
  });

  it('creates an idempotent card payment, lists only its household, and reverses both legs', async () => {
    const householdId = randomUUID();
    const userId = randomUUID();
    await setup.query('INSERT INTO households (id, name) VALUES ($1, $2)', [householdId, 'Synthetic transfer household']);
    await setup.query("INSERT INTO household_members (household_id, user_id, role) VALUES ($1, $2, 'member')", [householdId, userId]);
    const sourceAccountId = await createVerifiedAssetAccount(householdId);
    const card = await setup.query<{ id: string }>("INSERT INTO accounts (household_id, name, type, balance_class) VALUES ($1, 'Synthetic card', 'card', 'credit_card_liability') RETURNING id", [householdId]);
    const destinationAccountId = card.rows[0]!.id;
    await setup.query("INSERT INTO account_opening_snapshots (household_id, account_id, balance_cents, as_of_date, actor_user_id) VALUES ($1, $2, 1000, DATE '2020-01-01', $3)", [householdId, destinationAccountId, userId]);
    const payload = { householdId, kind: 'card_payment', status: 'paid', description: 'Synthetic card bill', amountCents: 250,
      competence: '2026-02-01', effectiveDate: '2026-02-15', sourceAccountId, destinationAccountId };
    const request = () => apiRequest('/api/v1/account-transfers', userId, { method: 'POST', headers: { 'idempotency-key': 'same-card-payment' }, body: JSON.stringify(payload) });
    const first = await createAccountTransfer(request());
    expect(first.status).toBe(201);
    const firstBody = await first.json() as { id: string };
    const second = await createAccountTransfer(request());
    expect((await second.json() as { id: string }).id).toBe(firstBody.id);
    const postings = await setup.query('SELECT id FROM account_postings WHERE source_type = $1 AND source_id = $2', ['account_transfer', firstBody.id]);
    expect(postings.rows).toHaveLength(2);
    const listed = await listAccountTransfers(apiRequest(`/api/v1/account-transfers?householdId=${householdId}`, userId));
    expect((await listed.json() as readonly { id: string }[]).map((row) => row.id)).toContain(firstBody.id);
    const otherUser = randomUUID();
    expect((await listAccountTransfers(apiRequest(`/api/v1/account-transfers?householdId=${householdId}`, otherUser))).status).toBe(404);
    const reversed = await reverseAccountTransfer(apiRequest(`/api/v1/account-transfers/${firstBody.id}/reverse?householdId=${householdId}`, userId, {
      method: 'POST', headers: { 'idempotency-key': 'reverse-card-payment' }, body: JSON.stringify({ reason: 'Correction' }),
    }), { params: Promise.resolve({ id: firstBody.id }) });
    expect(reversed.status).toBe(200);
    const finalPostings = await setup.query('SELECT id FROM account_postings WHERE source_type = $1 AND source_id = $2', ['account_transfer', firstBody.id]);
    expect(finalPostings.rows).toHaveLength(4);
    const planned = await createAccountTransfer(apiRequest('/api/v1/account-transfers', userId, {
      method: 'POST', headers: { 'idempotency-key': 'planned-card-payment' },
      body: JSON.stringify({ ...payload, status: 'planned', sourceAccountId: undefined, destinationAccountId: undefined }),
    }));
    expect(planned.status).toBe(201);
    const plannedId = (await planned.json() as { id: string }).id;
    expect((await setup.query('SELECT id FROM account_postings WHERE source_id = $1', [plannedId])).rows).toHaveLength(0);
    const missingPair = await settleAccountTransfer(apiRequest(`/api/v1/account-transfers/${plannedId}/settle?householdId=${householdId}`, userId, {
      method: 'POST', headers: { 'idempotency-key': 'settle-no-pair' }, body: JSON.stringify({ effectiveDate: '2026-02-15' }),
    }), { params: Promise.resolve({ id: plannedId }) });
    expect(missingPair.status).toBe(400);
    const settled = await settleAccountTransfer(apiRequest(`/api/v1/account-transfers/${plannedId}/settle?householdId=${householdId}`, userId, {
      method: 'POST', headers: { 'idempotency-key': 'settle-pair' }, body: JSON.stringify({ effectiveDate: '2026-02-15', sourceAccountId, destinationAccountId }),
    }), { params: Promise.resolve({ id: plannedId }) });
    expect(settled.status).toBe(200);
    expect((await setup.query('SELECT id FROM account_postings WHERE source_id = $1', [plannedId])).rows).toHaveLength(2);
  });
});

describe('manual account movements API', () => {
  it('records each manual change once, permits a negative balance, and reverses without deleting history', async () => {
    const householdId = randomUUID();
    const memberId = randomUUID();
    await setup.query('INSERT INTO households (id, name) VALUES ($1, $2)', [householdId, 'Synthetic manual account household']);
    await setup.query("INSERT INTO household_members (household_id, user_id, role) VALUES ($1, $2, 'member')", [householdId, memberId]);
    const accountId = await createVerifiedAssetAccount(householdId);
    const common = { householdId, effectiveDate: brazilToday() };
    const increase = await createManualAccountMovement(apiRequest(`/api/v1/accounts/${accountId}/manual-movements`, memberId, {
      method: 'POST', headers: { 'idempotency-key': 'manual-increase-1' },
      body: JSON.stringify({ ...common, kind: 'increase', amountCents: 1000, description: 'Synthetic deposit' }),
    }), { params: Promise.resolve({ id: accountId }) });
    expect(increase.status).toBe(201);
    const increaseBody = await increase.json() as { readonly id: string };
    const duplicate = await createManualAccountMovement(apiRequest(`/api/v1/accounts/${accountId}/manual-movements`, memberId, {
      method: 'POST', headers: { 'idempotency-key': 'manual-increase-1' },
      body: JSON.stringify({ ...common, kind: 'increase', amountCents: 1000, description: 'Synthetic deposit' }),
    }), { params: Promise.resolve({ id: accountId }) });
    expect((await duplicate.json() as { readonly id: string }).id).toBe(increaseBody.id);
    const decrease = await createManualAccountMovement(apiRequest(`/api/v1/accounts/${accountId}/manual-movements`, memberId, {
      method: 'POST', headers: { 'idempotency-key': 'manual-decrease-1' },
      body: JSON.stringify({ ...common, kind: 'decrease', amountCents: 1500, description: 'Synthetic debit' }),
    }), { params: Promise.resolve({ id: accountId }) });
    expect(decrease.status).toBe(201);
    const decreaseBody = await decrease.json() as { readonly id: string };
    const accounts = await listAccounts(apiRequest(`/api/v1/accounts?householdId=${householdId}`, memberId));
    expect((await accounts.json() as readonly { id: string; currentBalanceCents: number }[]).find((account) => account.id === accountId)?.currentBalanceCents).toBe(-500);
    const firstPostings = await setup.query('SELECT id FROM account_postings WHERE household_id = $1 AND source_type = \'account_adjustment\' AND source_id = $2',
      [householdId, increaseBody.id]);
    expect(firstPostings.rows).toHaveLength(1);
    const reversed = await reverseManualAccountMovement(apiRequest(`/api/v1/accounts/${accountId}/manual-movements/${decreaseBody.id}/reverse`, memberId, {
      method: 'POST', headers: { 'idempotency-key': 'manual-decrease-reverse-1' },
      body: JSON.stringify({ householdId, reason: 'Synthetic correction' }),
    }), { params: Promise.resolve({ id: accountId, movementId: decreaseBody.id }) });
    expect(reversed.status).toBe(200);
    const afterReverse = await listAccounts(apiRequest(`/api/v1/accounts?householdId=${householdId}`, memberId));
    expect((await afterReverse.json() as readonly { id: string; currentBalanceCents: number }[]).find((account) => account.id === accountId)?.currentBalanceCents).toBe(1000);
    const movementHistory = await listManualAccountMovements(apiRequest(`/api/v1/accounts/${accountId}/manual-movements?householdId=${householdId}`, memberId), { params: Promise.resolve({ id: accountId }) });
    expect((await movementHistory.json() as readonly { id: string; status: string }[]).find((movement) => movement.id === decreaseBody.id)?.status).toBe('reversed');
    const totalPostings = await setup.query('SELECT id FROM account_postings WHERE household_id = $1 AND source_type = \'account_adjustment\' AND source_id = $2',
      [householdId, decreaseBody.id]);
    expect(totalPostings.rows).toHaveLength(2);
  });
});

describe('investment ledger API', () => {
  it('permanently removes a movement and its audit while preserving account history with a compensating posting', async () => {
    const householdId = randomUUID();
    const memberId = randomUUID();
    await setup.query('INSERT INTO households (id, name) VALUES ($1, $2)', [householdId, 'Investment permanent removal']);
    await setup.query("INSERT INTO household_members (household_id, user_id, role) VALUES ($1, $2, 'member')", [householdId, memberId]);
    const account = await setup.query<{ readonly id: string }>("INSERT INTO accounts (household_id, name, type) VALUES ($1, 'Removal account', 'checking') RETURNING id", [householdId]);
    const accountId = account.rows[0]!.id;
    await confirmFixtureAssetAccount(householdId, accountId);
    expect((await createInvestmentOpening(apiRequest('/api/v1/investments/opening', memberId, {
      method: 'POST', headers: { 'idempotency-key': 'remove-investment-opening' }, body: JSON.stringify({ householdId, asOfDate: '2026-08-31', balanceCents: 0 }),
    }))).status).toBe(201);
    const created = await createInvestmentMovement(apiRequest('/api/v1/investments/movements', memberId, {
      method: 'POST', headers: { 'idempotency-key': 'remove-investment-contribution' }, body: JSON.stringify({ householdId, kind: 'contribution', amountCents: 500, movementDate: '2026-09-01', reason: 'To be removed', investmentName: 'Synthetic fund', sourceAccountId: accountId }),
    }));
    const movementId = (await created.json() as { readonly id: string }).id;

    const removed = await permanentlyRemoveInvestmentMovement(apiRequest(`/api/v1/investments/movements/${movementId}/remove`, memberId, {
      method: 'POST', headers: { 'idempotency-key': 'remove-investment-contribution' }, body: JSON.stringify({ householdId }),
    }), { params: Promise.resolve({ id: movementId }) });

    expect(removed.status).toBe(200);
    expect(await (await listInvestments(apiRequest(`/api/v1/investments?householdId=${householdId}`, memberId))).json()).toMatchObject({ balanceCents: 0, items: [] });
    expect((await setup.query("SELECT id FROM audit_events WHERE household_id = $1 AND entity_type = 'investment_movements' AND entity_id = $2", [householdId, movementId])).rows).toHaveLength(0);
    expect((await setup.query("SELECT amount_cents FROM account_postings WHERE household_id = $1 AND source_type = 'investment_movement' AND source_id = $2 ORDER BY source_revision", [householdId, movementId])).rows).toEqual([{ amount_cents: '-500' }, { amount_cents: '500' }]);
    expect((await setup.query("SELECT id FROM audit_events WHERE household_id = $1 AND entity_type = 'account_postings' AND entity_id IN (SELECT id FROM account_postings WHERE source_type = 'investment_movement' AND source_id = $2)", [householdId, movementId])).rows).toHaveLength(2);

    const alreadyReversed = await createInvestmentMovement(apiRequest('/api/v1/investments/movements', memberId, {
      method: 'POST', headers: { 'idempotency-key': 'remove-already-reversed-contribution' }, body: JSON.stringify({ householdId, kind: 'contribution', amountCents: 200, movementDate: '2026-09-02', reason: 'Already reversed', investmentName: 'Synthetic fund', sourceAccountId: accountId }),
    }));
    const reversedId = (await alreadyReversed.json() as { readonly id: string }).id;
    expect((await reverseInvestmentMovement(apiRequest(`/api/v1/investments/movements/${reversedId}/reverse`, memberId, {
      method: 'POST', headers: { 'idempotency-key': 'reverse-before-remove' }, body: JSON.stringify({ householdId, reason: 'Correction before permanent removal' }),
    }), { params: Promise.resolve({ id: reversedId }) })).status).toBe(200);
    expect((await permanentlyRemoveInvestmentMovement(apiRequest(`/api/v1/investments/movements/${reversedId}/remove`, memberId, {
      method: 'POST', headers: { 'idempotency-key': 'remove-after-reversal' }, body: JSON.stringify({ householdId }),
    }), { params: Promise.resolve({ id: reversedId }) })).status).toBe(200);
    expect((await setup.query("SELECT id FROM account_postings WHERE household_id = $1 AND source_type = 'investment_movement' AND source_id = $2", [householdId, reversedId])).rows).toHaveLength(2);
    expect((await setup.query("SELECT id FROM audit_events WHERE household_id = $1 AND entity_type = 'investment_movements' AND entity_id = $2", [householdId, reversedId])).rows).toHaveLength(0);
  });

  it('measures exact investment balance reads across ledger sizes and history pages', async () => {
    const householdId = randomUUID();
    const memberId = randomUUID();
    const today = brazilToday();
    const source = readFileSync(new URL('../../src/app/api/v1/investments/route.ts', import.meta.url), 'utf8');
    const statement = source.match(/client\.query<InvestmentLedgerSnapshotRow>\(\s*`([\s\S]*?)`,\s*\[householdId/)?.[1];
    expect(statement).toBeDefined();
    await setup.query('INSERT INTO households (id, name) VALUES ($1, $2)', [householdId, 'Synthetic investment read measurement']);
    await setup.query("INSERT INTO household_members (household_id, user_id, role) VALUES ($1, $2, 'member')", [householdId, memberId]);
    await setup.query('INSERT INTO investment_openings (household_id, as_of_date, balance_cents) VALUES ($1, $2::date, 0)', [householdId, previousDate(today)]);
    const account = await setup.query<{ readonly id: string }>("INSERT INTO accounts (household_id, name, type) VALUES ($1, 'Synthetic read account', 'checking') RETURNING id", [householdId]);
    await confirmFixtureAssetAccount(householdId, account.rows[0]!.id);
    const pageSize = 5;
    const pageSizeWithLookahead = pageSize + 1;
    const runtime = new Client({ connectionString: runtimeUrl.toString() });
    await runtime.connect();
    try {
      let previousSize = 0;
      for (const size of [20, 200, 1000]) {
        await setup.query('BEGIN');
        try {
          await setup.query('SET LOCAL session_replication_role = replica');
          await setup.query(
            `INSERT INTO investment_movements (household_id, kind, amount_cents, movement_date, reason,
               investment_name, source_account_id, created_at, updated_at)
             SELECT $1, 'contribution', 1, $2::date, 'Synthetic read measurement', 'Synthetic fund', $3,
               TIMESTAMPTZ '2026-09-01 00:00:00+00' + sequence * INTERVAL '1 second',
               TIMESTAMPTZ '2026-09-01 00:00:00+00' + sequence * INTERVAL '1 second'
             FROM generate_series($4::int, $5::int) AS sequence`,
            [householdId, today, account.rows[0]!.id, previousSize + 1, size],
          );
          await setup.query('COMMIT');
        } catch (error: unknown) {
          await setup.query('ROLLBACK');
          throw error;
        }
        previousSize = size;
        await setup.query('ANALYZE investment_movements');
        const deepCursor = await setup.query<{ readonly id: string; readonly created_at: string }>(
          `SELECT id, to_char(created_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"') AS created_at
           FROM investment_movements WHERE household_id = $1
           ORDER BY created_at DESC, id DESC OFFSET $2 LIMIT 1`, [householdId, size - pageSize],
        );
        for (const cursor of [null, deepCursor.rows[0]!]) {
          const suffix = cursor === null ? '' : `&cursorCreatedAt=${encodeURIComponent(cursor.created_at)}&cursorId=${cursor.id}`;
          const response = await listInvestments(apiRequest(`/api/v1/investments?householdId=${householdId}&limit=${pageSize}${suffix}`, memberId));
          expect(response.status).toBe(200);
          const body = await response.json() as { readonly balanceCents: number; readonly items: readonly unknown[] };
          expect(body.balanceCents).toBe(size);
          expect(body.items).toHaveLength(cursor === null ? pageSize : pageSize - 1);
          await runtime.query('BEGIN');
          try {
            await runtime.query('SET LOCAL ROLE app_authenticated');
            await runtime.query("SELECT set_config('request.jwt.claim.sub', $1, true)", [memberId]);
            const plan = await runtime.query<{ readonly 'QUERY PLAN': readonly [{ readonly Plan: unknown }] }>(
              `EXPLAIN (ANALYZE, BUFFERS, FORMAT JSON) ${statement!}`,
              [householdId, cursor?.created_at ?? null, cursor?.id ?? null, pageSizeWithLookahead],
            );
            type PlanNode = { readonly 'Node Type': string; readonly 'Relation Name'?: string; readonly Alias?: string;
              readonly 'Actual Rows': number; readonly 'Actual Loops': number; readonly Plans?: readonly PlanNode[] };
            const scans: PlanNode[] = [];
            const visit = (node: PlanNode): void => {
              if (node['Relation Name'] === 'investment_movements') scans.push(node);
              node.Plans?.forEach(visit);
            };
            visit(plan.rows[0]!['QUERY PLAN'][0].Plan as PlanNode);
            const balanceRows = scans.filter((node) => node.Alias === 'movement')
              .reduce((sum, node) => sum + node['Actual Rows'] * node['Actual Loops'], 0);
            const historyRows = scans.filter((node) => node.Alias === 'movement_1')
              .reduce((sum, node) => sum + node['Actual Rows'] * node['Actual Loops'], 0);
            expect(balanceRows).toBe(size);
            if (size >= 200) expect(historyRows).toBeLessThanOrEqual(pageSizeWithLookahead);
            console.info(JSON.stringify({ investmentReadPlan: { ledgerRows: size, page: cursor === null ? 'first' : 'deep', balanceRows, historyRows,
              scans: scans.map((node) => ({ alias: node.Alias, type: node['Node Type'], rows: node['Actual Rows'], loops: node['Actual Loops'] })) } }));
            await runtime.query('COMMIT');
          } catch (error: unknown) {
            await runtime.query('ROLLBACK');
            throw error;
          }
        }
      }
      await setup.query(
        `INSERT INTO investment_movements (household_id, kind, amount_cents, movement_date, reason,
           investment_name, source_account_id)
         VALUES ($1, 'contribution', 1, $2::date, 'New synthetic movement', 'Synthetic fund', $3)`,
        [householdId, today, account.rows[0]!.id],
      );
      const refreshed = await listInvestments(apiRequest(`/api/v1/investments?householdId=${householdId}&limit=5`, memberId));
      const refreshedBody = await refreshed.json() as { readonly balanceCents: number; readonly items: readonly { readonly reason: string }[] };
      expect(refreshedBody.balanceCents).toBe(1001);
      expect(refreshedBody.items[0]?.reason).toBe('New synthetic movement');
    } finally {
      await runtime.end();
    }
  });

  it('rejects future Brazil-local investment dates and accepts today', async () => {
    const householdId = randomUUID();
    const memberId = randomUUID();
    const today = brazilToday();
    const tomorrow = nextDate(today);
    await setup.query('INSERT INTO households (id, name) VALUES ($1, $2)', [householdId, 'Investment date boundary household']);
    await setup.query("INSERT INTO household_members (household_id, user_id, role) VALUES ($1, $2, 'member')", [householdId, memberId]);
    const futureOpening = await createInvestmentOpening(apiRequest('/api/v1/investments/opening', memberId, {
      method: 'POST', headers: { 'idempotency-key': 'future-opening' },
      body: JSON.stringify({ householdId, asOfDate: tomorrow, balanceCents: 0 }),
    }));
    expect(futureOpening.status).toBe(400);
    const validOpening = await createInvestmentOpening(apiRequest('/api/v1/investments/opening', memberId, {
      method: 'POST', headers: { 'idempotency-key': 'today-opening' },
      body: JSON.stringify({ householdId, asOfDate: today, balanceCents: 0 }),
    }));
    expect(validOpening.status).toBe(201);

    const movementHouseholdId = randomUUID();
    const movementMemberId = randomUUID();
    await setup.query('INSERT INTO households (id, name) VALUES ($1, $2)', [movementHouseholdId, 'Investment movement date household']);
    await setup.query("INSERT INTO household_members (household_id, user_id, role) VALUES ($1, $2, 'member')", [movementHouseholdId, movementMemberId]);
    const movementAccount = await setup.query<{ readonly id: string }>("INSERT INTO accounts (household_id, name, type) VALUES ($1, 'Investment source', 'checking') RETURNING id", [movementHouseholdId]);
    await confirmFixtureAssetAccount(movementHouseholdId, movementAccount.rows[0]!.id);
    await setup.query('INSERT INTO investment_openings (household_id, as_of_date, balance_cents) VALUES ($1, $2::date, 0)', [movementHouseholdId, previousDate(today)]);
    const movementRequest = (movementDate: string, idempotencyKey: string) => createInvestmentMovement(apiRequest('/api/v1/investments/movements', movementMemberId, {
      method: 'POST', headers: { 'idempotency-key': idempotencyKey },
      body: JSON.stringify({ householdId: movementHouseholdId, kind: 'contribution', amountCents: 1, movementDate, reason: 'Date boundary test', investmentName: 'Bond', sourceAccountId: movementAccount.rows[0]!.id }),
    }));
    expect((await movementRequest(tomorrow, 'future-movement')).status).toBe(400);
    const validMovement = await createInvestmentMovement(apiRequest('/api/v1/investments/movements', movementMemberId, {
      method: 'POST', headers: { 'idempotency-key': 'today-movement' },
      body: JSON.stringify({ householdId: movementHouseholdId, kind: 'contribution', amountCents: 1, movementDate: today, reason: 'Date boundary test', investmentName: 'Bond', sourceAccountId: movementAccount.rows[0]!.id }),
    }));
    expect(validMovement.status).toBe(201);

    await setup.query('ALTER TABLE investment_movements DISABLE TRIGGER investment_movements_reject_future_date');
    try {
      await setup.query(
        `INSERT INTO investment_movements (household_id, kind, amount_cents, movement_date, reason, investment_name, source_account_id)
         VALUES ($1, 'contribution', 5000, $2::date, 'Legacy future-date fixture', 'Bond', $3)`,
        [movementHouseholdId, tomorrow, movementAccount.rows[0]!.id],
      );
    } finally {
      await setup.query('ALTER TABLE investment_movements ENABLE TRIGGER investment_movements_reject_future_date');
    }
    const ledger = await listInvestments(apiRequest(`/api/v1/investments?householdId=${movementHouseholdId}`, movementMemberId));
    expect(ledger.status).toBe(200);
    expect(await ledger.json()).toMatchObject({ balanceCents: 1, items: [{ movementDate: tomorrow }, { movementDate: today }] });
  });

  it('configures one opening and records, lists, reverses, and audits movements without ordinary transactions', async () => {
    const householdId = randomUUID();
    const memberId = randomUUID();
    await setup.query('INSERT INTO households (id, name) VALUES ($1, $2)', [householdId, 'Investment API household']);
    await setup.query("INSERT INTO household_members (household_id, user_id, role) VALUES ($1, $2, 'member')", [householdId, memberId]);
    const account = await setup.query<{ readonly id: string }>("INSERT INTO accounts (household_id, name, type) VALUES ($1, 'Investment source', 'checking') RETURNING id", [householdId]);
    const accountId = account.rows[0]!.id;
    expect(await (await listInvestments(apiRequest(`/api/v1/investments?householdId=${householdId}`, memberId))).json()).toMatchObject({ opening: null, balanceCents: 0, items: [] });
    await confirmFixtureAssetAccount(householdId, accountId);

    const openingRequest = () => apiRequest('/api/v1/investments/opening', memberId, { method: 'POST', headers: { 'idempotency-key': 'opening' }, body: JSON.stringify({ householdId, asOfDate: '2026-08-31', balanceCents: 1_000 }) });
    const opening = await createInvestmentOpening(openingRequest());
    expect(opening.status).toBe(201);
    const openingId = (await opening.json() as { readonly id: string }).id;
    expect(await (await createInvestmentOpening(openingRequest())).json()).toMatchObject({ id: openingId });
    expect((await createInvestmentOpening(apiRequest('/api/v1/investments/opening', memberId, { method: 'POST', headers: { 'idempotency-key': 'another-opening' }, body: JSON.stringify({ householdId, asOfDate: '2026-08-31', balanceCents: 2_000 }) }))).status).toBe(409);
    expect((await createInvestmentOpening(apiRequest('/api/v1/investments/opening', memberId, { method: 'POST', body: JSON.stringify({ householdId, asOfDate: '2026-08-31', balanceCents: 1_000 }) }))).status).toBe(400);

    const contributionBody = { householdId, kind: 'contribution', amountCents: 200, movementDate: '2026-09-01', reason: 'Invested savings', investmentName: 'Treasury Bond', sourceAccountId: accountId };
    const contributionRequest = () => apiRequest('/api/v1/investments/movements', memberId, { method: 'POST', headers: { 'idempotency-key': 'contribution' }, body: JSON.stringify(contributionBody) });
    const contribution = await createInvestmentMovement(contributionRequest());
    expect(contribution.status).toBe(201);
    const contributionId = (await contribution.json() as { readonly id: string }).id;
    expect(await (await createInvestmentMovement(contributionRequest())).json()).toMatchObject({ id: contributionId });
    expect((await createInvestmentMovement(apiRequest('/api/v1/investments/movements', memberId, { method: 'POST', headers: { 'idempotency-key': 'contribution' }, body: JSON.stringify({ ...contributionBody, amountCents: 201 }) }))).status).toBe(409);
    expect((await createInvestmentMovement(apiRequest('/api/v1/investments/movements', memberId, { method: 'POST', headers: { 'idempotency-key': 'missing-product' }, body: JSON.stringify({ ...contributionBody, investmentName: '' }) }))).status).toBe(400);
    expect((await createInvestmentMovement(apiRequest('/api/v1/investments/movements', memberId, { method: 'POST', headers: { 'idempotency-key': 'bad-account' }, body: JSON.stringify({ ...contributionBody, sourceAccountId: randomUUID() }) }))).status).toBe(400);
    const withdrawal = await createInvestmentMovement(apiRequest('/api/v1/investments/movements', memberId, { method: 'POST', headers: { 'idempotency-key': 'withdrawal' }, body: JSON.stringify({ householdId, kind: 'withdrawal', amountCents: 100, movementDate: '2026-09-02', reason: 'Cash needed', investmentName: 'Treasury Bond', institutionName: 'XP', destinationAccountId: accountId }) }));
    expect(withdrawal.status).toBe(201);
    const withdrawalId = (await withdrawal.json() as { readonly id: string }).id;
    expect(await (await listInvestments(apiRequest(`/api/v1/investments?householdId=${householdId}`, memberId))).json()).toMatchObject({ opening: { id: openingId }, balanceCents: 100, items: [{ kind: 'withdrawal' }, { id: contributionId }] });
    const reverseWithdrawal = await reverseInvestmentMovement(apiRequest(`/api/v1/investments/movements/${withdrawalId}/reverse`, memberId, { method: 'POST', headers: { 'idempotency-key': 'reverse-withdrawal' }, body: JSON.stringify({ householdId, reason: 'Undo test withdrawal' }) }), { params: Promise.resolve({ id: withdrawalId }) });
    expect(reverseWithdrawal.status).toBe(200);
    const reverseRequest = () => apiRequest(`/api/v1/investments/movements/${contributionId}/reverse`, memberId, { method: 'POST', headers: { 'idempotency-key': 'reverse-contribution' }, body: JSON.stringify({ householdId, reason: 'Duplicate investment' }) });
    const reversed = await reverseInvestmentMovement(reverseRequest(), { params: Promise.resolve({ id: contributionId }) });
    expect(reversed.status).toBe(200);
    expect((await reverseInvestmentMovement(reverseRequest(), { params: Promise.resolve({ id: contributionId }) })).status).toBe(200);
    expect(await (await listInvestments(apiRequest(`/api/v1/investments?householdId=${householdId}`, memberId))).json()).toMatchObject({ balanceCents: 0, items: [{ status: 'reversed' }, { status: 'reversed' }] });
    const audit = await getInvestmentMovementAudit(apiRequest(`/api/v1/investments/movements/${contributionId}/audit?householdId=${householdId}`, memberId), { params: Promise.resolve({ id: contributionId }) });
    expect(await audit.json()).toMatchObject({ items: [{ action: 'UPDATE' }, { action: 'INSERT' }] });
    const auditPage = await getInvestmentMovementAudit(apiRequest(`/api/v1/investments/movements/${contributionId}/audit?householdId=${householdId}&limit=1`, memberId), { params: Promise.resolve({ id: contributionId }) });
    const firstAudit = await auditPage.json() as { readonly items: readonly { id: string; action: string }[]; readonly nextCursor: { createdAt: string; id: string } };
    expect(firstAudit.items).toHaveLength(1);
    expect(firstAudit.nextCursor).toBeTruthy();
    const storedAudit = await setup.query<{ readonly id: string; readonly exact_created_at: string }>(
      `SELECT id, to_char(created_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"') AS exact_created_at
       FROM audit_events WHERE household_id = $1 AND entity_type = 'investment_movements' AND entity_id = $2
       ORDER BY created_at DESC, id DESC`, [householdId, contributionId],
    );
    expect(firstAudit.nextCursor).toEqual({ id: storedAudit.rows[0]?.id, createdAt: storedAudit.rows[0]?.exact_created_at });
    const laterAudit = await getInvestmentMovementAudit(apiRequest(`/api/v1/investments/movements/${contributionId}/audit?householdId=${householdId}&limit=1&cursorCreatedAt=${encodeURIComponent(firstAudit.nextCursor.createdAt)}&cursorId=${firstAudit.nextCursor.id}`, memberId), { params: Promise.resolve({ id: contributionId }) });
    const secondAudit = await laterAudit.json() as { readonly items: readonly { id: string; action: string }[]; readonly nextCursor: null };
    expect(secondAudit).toMatchObject({ items: [{ action: 'INSERT' }], nextCursor: null });
    expect([firstAudit.items[0]?.id, secondAudit.items[0]?.id]).toEqual(storedAudit.rows.map((row) => row.id));
    const ordinary = await setup.query<{ readonly count: string }>('SELECT count(*)::text AS count FROM transactions WHERE household_id = $1', [householdId]);
    expect(ordinary.rows[0]?.count).toBe('0');
    const storedAccount = await setup.query<{ readonly opening_balance_cents: string }>('SELECT opening_balance_cents::text FROM accounts WHERE id = $1', [accountId]);
    expect(storedAccount.rows[0]?.opening_balance_cents).toBe('0');
    const openingAudit = await setup.query<{ readonly actor_user_id: string }>("SELECT actor_user_id FROM audit_events WHERE entity_type = 'investment_openings' AND entity_id = $1", [openingId]);
    expect(openingAudit.rows[0]?.actor_user_id).toBe(memberId);

    const planned = await createInvestmentMovement(apiRequest('/api/v1/investments/movements', memberId, {
      method: 'POST', headers: { 'idempotency-key': 'planned-investment' },
      body: JSON.stringify({ householdId, kind: 'contribution', amountCents: 50, movementDate: '2026-09-03', reason: 'Planned deposit', investmentName: 'Treasury Bond', institutionName: 'XP', status: 'planned' }),
    }));
    expect(planned.status).toBe(201);
    const plannedId = (await planned.json() as { readonly id: string }).id;
    const plannedLedger = await (await listInvestments(apiRequest(`/api/v1/investments?householdId=${householdId}`, memberId))).json() as { readonly balanceCents: number; readonly items: readonly { readonly id: string; readonly status: string; readonly accountImpactCents: number }[] };
    expect(plannedLedger.balanceCents).toBe(0);
    expect(plannedLedger.items.find((item) => item.id === plannedId)).toMatchObject({ status: 'planned', accountImpactCents: 0 });
    expect((await setup.query("SELECT id FROM account_postings WHERE source_type = 'investment_movement' AND source_id = $1", [plannedId])).rows).toHaveLength(0);
    const completed = await completeInvestmentMovement(apiRequest(`/api/v1/investments/movements/${plannedId}/complete`, memberId, {
      method: 'POST', headers: { 'idempotency-key': 'complete-planned-investment' }, body: JSON.stringify({ householdId, accountId }),
    }), { params: Promise.resolve({ id: plannedId }) });
    expect(completed.status).toBe(200);
    const completedLedger = await (await listInvestments(apiRequest(`/api/v1/investments?householdId=${householdId}`, memberId))).json() as { readonly balanceCents: number; readonly items: readonly { readonly id: string; readonly status: string; readonly accountImpactCents: number }[] };
    expect(completedLedger.balanceCents).toBe(50);
    expect(completedLedger.items.find((item) => item.id === plannedId)).toMatchObject({ status: 'completed', accountImpactCents: -50 });
    expect((await setup.query("SELECT amount_cents FROM account_postings WHERE source_type = 'investment_movement' AND source_id = $1", [plannedId])).rows).toEqual([{ amount_cents: '-50' }]);
  });

  it('rejects unsafe balance overflow and negative daily balances while keeping earlier movements intact', async () => {
    const householdId = randomUUID();
    const memberId = randomUUID();
    await setup.query('INSERT INTO households (id, name) VALUES ($1, $2)', [householdId, 'Investment balance guards']);
    await setup.query("INSERT INTO household_members (household_id, user_id, role) VALUES ($1, $2, 'member')", [householdId, memberId]);
    const account = await setup.query<{ readonly id: string }>("INSERT INTO accounts (household_id, name, type) VALUES ($1, 'Investment guard account', 'checking') RETURNING id", [householdId]);
    const accountId = account.rows[0]!.id;
    await confirmFixtureAssetAccount(householdId, accountId);
    const initial = await createInvestmentMovement(apiRequest('/api/v1/investments/movements', memberId, { method: 'POST', headers: { 'idempotency-key': 'without-opening' }, body: JSON.stringify({ householdId, kind: 'contribution', amountCents: 1, movementDate: '2026-09-01', reason: 'First application', investmentName: 'Bond', institutionName: 'XP', sourceAccountId: accountId }) }));
    expect(initial.status).toBe(201);
    const initialId = (await initial.json() as { readonly id: string }).id;
    const overflow = await createInvestmentMovement(apiRequest('/api/v1/investments/movements', memberId, { method: 'POST', headers: { 'idempotency-key': 'overflow' }, body: JSON.stringify({ householdId, kind: 'contribution', amountCents: Number.MAX_SAFE_INTEGER, movementDate: '2026-09-02', reason: 'Maximum safe amount plus prior amount', investmentName: 'Bond', institutionName: 'XP', sourceAccountId: accountId }) }));
    expect(overflow.status).toBe(422);
    expect((await reverseInvestmentMovement(apiRequest(`/api/v1/investments/movements/${initialId}/reverse`, memberId, { method: 'POST', headers: { 'idempotency-key': 'reverse-initial' }, body: JSON.stringify({ householdId, reason: 'Reset synthetic test' }) }), { params: Promise.resolve({ id: initialId }) })).status).toBe(200);
    const maxContribution = await createInvestmentMovement(apiRequest('/api/v1/investments/movements', memberId, { method: 'POST', headers: { 'idempotency-key': 'max-contribution' }, body: JSON.stringify({ householdId, kind: 'contribution', amountCents: Number.MAX_SAFE_INTEGER, movementDate: '2026-09-02', reason: 'Maximum safe amount', investmentName: 'Bond', institutionName: 'XP', sourceAccountId: accountId }) }));
    expect(maxContribution.status).toBe(201);
    const negative = await createInvestmentMovement(apiRequest('/api/v1/investments/movements', memberId, { method: 'POST', headers: { 'idempotency-key': 'negative' }, body: JSON.stringify({ householdId, kind: 'withdrawal', amountCents: Number.MAX_SAFE_INTEGER, movementDate: '2026-09-03', reason: 'Withdrawal', investmentName: 'Bond', institutionName: 'XP', destinationAccountId: accountId }) }));
    expect(negative.status, await negative.clone().text()).toBe(201);
    const negativeAdjustment = await createInvestmentMovement(apiRequest('/api/v1/investments/movements', memberId, { method: 'POST', headers: { 'idempotency-key': 'negative-adjustment' }, body: JSON.stringify({ householdId, kind: 'valuation_adjustment', amountCents: -1, movementDate: '2026-09-04', reason: 'Loss' }) }));
    expect(negativeAdjustment.status).toBe(409);
    expect(await (await listInvestments(apiRequest(`/api/v1/investments?householdId=${householdId}`, memberId))).json()).toMatchObject({ balanceCents: 0 });
  });

  it('pages household history, isolates members, and rejects reversal that invalidates a later day', async () => {
    const householdId = randomUUID();
    const memberId = randomUUID();
    const outsiderId = randomUUID();
    await setup.query('INSERT INTO households (id, name) VALUES ($1, $2)', [householdId, 'Investment API history']);
    await setup.query("INSERT INTO household_members (household_id, user_id, role) VALUES ($1, $2, 'member')", [householdId, memberId]);
    const account = await setup.query<{ readonly id: string }>("INSERT INTO accounts (household_id, name, type) VALUES ($1, 'History account', 'checking') RETURNING id", [householdId]);
    const accountId = account.rows[0]!.id;
    const create = (kind: 'contribution' | 'withdrawal', amountCents: number, movementDate: string, key: string) => createInvestmentMovement(apiRequest('/api/v1/investments/movements', memberId, {
      method: 'POST', headers: { 'idempotency-key': key }, body: JSON.stringify({ householdId, kind, amountCents, movementDate, reason: 'Recorded movement', ...(kind === 'contribution' ? { investmentName: 'Index fund', sourceAccountId: accountId } : { destinationAccountId: accountId }) }),
    }));
    await confirmFixtureAssetAccount(householdId, accountId);
    expect((await createInvestmentOpening(apiRequest('/api/v1/investments/opening', memberId, { method: 'POST', headers: { 'idempotency-key': 'history-opening' }, body: JSON.stringify({ householdId, asOfDate: '2026-08-31', balanceCents: 0 }) }))).status).toBe(201);
    const contribution = await create('contribution', 300, '2026-09-01', 'history-contribution');
    const contributionId = (await contribution.json() as { readonly id: string }).id;
    expect((await create('withdrawal', 200, '2026-09-01', 'same-day-withdrawal')).status).toBe(201);
    expect((await create('withdrawal', 100, '2026-09-02', 'later-withdrawal')).status).toBe(201);
    expect((await create('withdrawal', 1, '2026-09-03', 'negative-day')).status).toBe(409);
    const firstPage = await listInvestments(apiRequest(`/api/v1/investments?householdId=${householdId}&limit=1`, memberId));
    const first = await firstPage.json() as { readonly balanceCents: number; readonly items: readonly { id: string }[]; readonly nextCursor: { createdAt: string; id: string } };
    expect(first.balanceCents).toBe(0);
    expect(first.items).toHaveLength(1);
    expect(first.nextCursor).toBeTruthy();
    const secondPage = await listInvestments(apiRequest(`/api/v1/investments?householdId=${householdId}&limit=1&cursorCreatedAt=${encodeURIComponent(first.nextCursor.createdAt)}&cursorId=${first.nextCursor.id}`, memberId));
    const second = await secondPage.json() as { readonly items: readonly { id: string }[] };
    expect(second.items).toHaveLength(1);
    expect(second.items[0]?.id).not.toBe(first.items[0]?.id);
    expect((await listInvestments(apiRequest(`/api/v1/investments?householdId=${householdId}`, outsiderId))).status).toBe(404);
    expect((await getInvestmentMovementAudit(apiRequest(`/api/v1/investments/movements/${contributionId}/audit?householdId=${householdId}`, outsiderId), { params: Promise.resolve({ id: contributionId }) })).status).toBe(404);
    const reverse = () => reverseInvestmentMovement(apiRequest(`/api/v1/investments/movements/${contributionId}/reverse`, memberId, { method: 'POST', headers: { 'idempotency-key': 'invalid-reverse' }, body: JSON.stringify({ householdId, reason: 'Attempted correction' }) }), { params: Promise.resolve({ id: contributionId }) });
    expect((await reverse()).status).toBe(409);
    expect((await reverse()).status).toBe(409);
    expect(await (await listInvestments(apiRequest(`/api/v1/investments?householdId=${householdId}`, memberId))).json()).toMatchObject({ balanceCents: 0, items: [{ status: 'completed' }, { status: 'completed' }, { id: contributionId, status: 'completed' }] });
  });

  it('serializes concurrent withdrawals against investment movements', async () => {
    const householdId = randomUUID();
    const memberId = randomUUID();
    await setup.query('INSERT INTO households (id, name) VALUES ($1, $2)', [householdId, 'Investment concurrent writes']);
    await setup.query("INSERT INTO household_members (household_id, user_id, role) VALUES ($1, $2, 'member')", [householdId, memberId]);
    const account = await setup.query<{ readonly id: string }>("INSERT INTO accounts (household_id, name, type) VALUES ($1, 'Concurrent account', 'checking') RETURNING id", [householdId]);
    const accountId = account.rows[0]!.id;
    await confirmFixtureAssetAccount(householdId, accountId);
    expect((await createInvestmentMovement(apiRequest('/api/v1/investments/movements', memberId, { method: 'POST', headers: { 'idempotency-key': 'concurrent-base' }, body: JSON.stringify({ householdId, kind: 'contribution', amountCents: 100, movementDate: '2026-08-31', reason: 'Base application', investmentName: 'Fund', institutionName: 'XP', sourceAccountId: accountId }) }))).status).toBe(201);
    const results = await Promise.all([1, 2].map((index) => createInvestmentMovement(apiRequest('/api/v1/investments/movements', memberId, {
      method: 'POST', headers: { 'idempotency-key': `concurrent-withdrawal-${index}` }, body: JSON.stringify({ householdId, kind: 'withdrawal', amountCents: 80, movementDate: '2026-09-01', reason: 'Concurrent withdrawal', destinationAccountId: accountId }),
    }))));
    expect(results.map((result) => result.status).sort()).toEqual([201, 409]);
    expect(await (await listInvestments(apiRequest(`/api/v1/investments?householdId=${householdId}`, memberId))).json()).toMatchObject({ balanceCents: 20, items: [{ amountCents: 80 }, { amountCents: 100 }] });
  });
});

afterAll(async () => {
  await setup.end();
  await runtime.end();
  const { closeDatabasePool } = await import('../../src/server/database.js');
  await closeDatabasePool();
  await admin.query(`DROP DATABASE IF EXISTS ${quoteIdentifier(databaseName)} WITH (FORCE)`);
  await admin.end();
});

describe('account and category API', () => {
  it('requires administrator confirmation of an immutable account opening and keeps legacy amounts unverified', async () => {
    const householdId = randomUUID();
    const administratorId = randomUUID();
    const memberId = randomUUID();
    await setup.query('INSERT INTO households (id, name) VALUES ($1, $2)', [householdId, 'Opening API household']);
    await setup.query("INSERT INTO household_members (household_id, user_id, role) VALUES ($1, $2, 'administrator'), ($1, $3, 'member')", [householdId, administratorId, memberId]);
    const created = await createAccount(apiRequest('/api/v1/accounts', administratorId, {
      method: 'POST', body: JSON.stringify({ householdId, name: 'Cash', type: 'checking', balanceClass: 'asset' }),
    }));
    expect(created.status).toBe(201);
    const account = await created.json() as { readonly id: string; readonly opening: unknown };
    expect(account.opening).toBeNull();
    expect(account).not.toHaveProperty('openingBalanceCents');
    const openingPath = `/api/v1/accounts/${account.id}/opening?householdId=${householdId}`;
    const requestBody = { asOfDate: previousDate(brazilToday()), balanceCents: 1234 };
    const forbidden = await confirmAccountOpening(apiRequest(openingPath, memberId, { method: 'POST', body: JSON.stringify(requestBody) }), { params: Promise.resolve({ id: account.id }) });
    expect(forbidden.status).toBe(403);
    const crossHousehold = await confirmAccountOpening(apiRequest(`/api/v1/accounts/${account.id}/opening?householdId=${randomUUID()}`, administratorId, { method: 'POST', body: JSON.stringify(requestBody) }), { params: Promise.resolve({ id: account.id }) });
    expect(crossHousehold.status).toBe(404);
    const future = await confirmAccountOpening(apiRequest(openingPath, administratorId, { method: 'POST', body: JSON.stringify({ ...requestBody, asOfDate: nextDate(brazilToday()) }) }), { params: Promise.resolve({ id: account.id }) });
    expect(future.status).toBe(400);
    const yearZero = await confirmAccountOpening(apiRequest(openingPath, administratorId, { method: 'POST', body: JSON.stringify({ ...requestBody, asOfDate: '0000-01-01' }) }), { params: Promise.resolve({ id: account.id }) });
    expect(yearZero.status).toBe(400);
    const confirmed = await confirmAccountOpening(apiRequest(openingPath, administratorId, { method: 'POST', body: JSON.stringify(requestBody) }), { params: Promise.resolve({ id: account.id }) });
    expect(confirmed.status).toBe(201);
    const openingAudit = await setup.query<{ readonly actor_user_id: string; readonly action: string }>(
      "SELECT actor_user_id, action FROM audit_events WHERE household_id = $1 AND entity_type = 'account_opening_snapshots'",
      [householdId],
    );
    expect(openingAudit.rows).toEqual([{ actor_user_id: administratorId, action: 'INSERT' }]);
    const duplicate = await confirmAccountOpening(apiRequest(openingPath, administratorId, { method: 'POST', body: JSON.stringify(requestBody) }), { params: Promise.resolve({ id: account.id }) });
    expect(duplicate.status).toBe(409);
    const reclassify = await updateAccount(apiRequest(`/api/v1/accounts/${account.id}?householdId=${householdId}`, administratorId, { method: 'PATCH', body: JSON.stringify({ balanceClass: 'credit_card_liability' }) }), { params: Promise.resolve({ id: account.id }) });
    expect(reclassify.status).toBe(409);
    const listed = await listAccounts(apiRequest(`/api/v1/accounts?householdId=${householdId}`, memberId));
    const listedBody = await listed.json() as readonly Record<string, unknown>[];
    expect(listedBody).toMatchObject([{ id: account.id, opening: requestBody }]);
    expect(listedBody[0]).not.toHaveProperty('openingBalanceCents');
    const rewrite = await updateAccount(apiRequest(`/api/v1/accounts/${account.id}?householdId=${householdId}`, administratorId, { method: 'PATCH', body: JSON.stringify({ openingBalanceCents: 9999 }) }), { params: Promise.resolve({ id: account.id }) });
    expect(rewrite.status).toBe(400);

    const cardResponse = await createAccount(apiRequest('/api/v1/accounts', administratorId, {
      method: 'POST', body: JSON.stringify({ householdId, name: 'Card', type: 'credit card', balanceClass: 'credit_card_liability' }),
    }));
    const card = await cardResponse.json() as { readonly id: string };
    const cardPath = `/api/v1/accounts/${card.id}/opening?householdId=${householdId}`;
    const negativeCardOpening = await confirmAccountOpening(apiRequest(cardPath, administratorId, {
      method: 'POST', body: JSON.stringify({ asOfDate: requestBody.asOfDate, balanceCents: -1 }),
    }), { params: Promise.resolve({ id: card.id }) });
    expect(negativeCardOpening.status).toBe(400);
    const zeroCardOpening = await confirmAccountOpening(apiRequest(cardPath, administratorId, {
      method: 'POST', body: JSON.stringify({ asOfDate: requestBody.asOfDate, balanceCents: 0 }),
    }), { params: Promise.resolve({ id: card.id }) });
    expect(zeroCardOpening.status).toBe(201);
    const owedCardResponse = await createAccount(apiRequest('/api/v1/accounts', administratorId, {
      method: 'POST', body: JSON.stringify({ householdId, name: 'Card with amount owed', type: 'credit card', balanceClass: 'credit_card_liability' }),
    }));
    const owedCard = await owedCardResponse.json() as { readonly id: string };
    const positiveCardOpening = await confirmAccountOpening(apiRequest(`/api/v1/accounts/${owedCard.id}/opening?householdId=${householdId}`, administratorId, {
      method: 'POST', body: JSON.stringify({ asOfDate: requestBody.asOfDate, balanceCents: 1500 }),
    }), { params: Promise.resolve({ id: owedCard.id }) });
    expect(positiveCardOpening.status).toBe(201);
  });

  it('requires an audited administrator correction before opening an account with a mismatched legacy payment', async () => {
    const householdId = randomUUID();
    const administratorId = randomUUID();
    const memberId = randomUUID();
    await setup.query('INSERT INTO households (id, name) VALUES ($1, $2)', [householdId, 'Legacy reconciliation API household']);
    await setup.query(
      "INSERT INTO household_members (household_id, user_id, role) VALUES ($1, $2, 'administrator'), ($1, $3, 'member')",
      [householdId, administratorId, memberId],
    );
    const accountResponse = await createAccount(apiRequest('/api/v1/accounts', administratorId, {
      method: 'POST', body: JSON.stringify({ householdId, name: 'Legacy asset', type: 'checking', balanceClass: 'asset' }),
    }));
    const accountId = (await accountResponse.json() as { readonly id: string }).id;
    await setup.query('BEGIN');
    try {
      await setup.query('SET LOCAL session_replication_role = replica');
      await setup.query(
        `INSERT INTO transactions (household_id, type, description, amount_cents, accounting_period,
           settled_at, status, responsible_party, account_id, payment_method)
         VALUES ($1, 'expense', 'Legacy credit card record', 250, $2::date, $3::timestamptz,
           'paid', 'shared', $4, 'credit_card')`,
        [householdId, `${brazilToday().slice(0, 7)}-01`, `${brazilToday()}T12:00:00.000Z`, accountId],
      );
      await setup.query('COMMIT');
    } catch (error: unknown) {
      await setup.query('ROLLBACK');
      throw error;
    }
    const legacy = await setup.query<{ readonly id: string }>(
      "SELECT id FROM transactions WHERE household_id = $1 AND description = 'Legacy credit card record'",
      [householdId],
    );
    const transactionId = legacy.rows[0]!.id;
    const openingPath = `/api/v1/accounts/${accountId}/opening?householdId=${householdId}`;
    const openingBody = { asOfDate: previousDate(brazilToday()), balanceCents: 1000 };
    const blockedOpening = await confirmAccountOpening(apiRequest(openingPath, administratorId, {
      method: 'POST', headers: { 'idempotency-key': 'legacy-opening-blocked' }, body: JSON.stringify(openingBody),
    }), { params: Promise.resolve({ id: accountId }) });
    expect(blockedOpening.status).toBe(400);

    const transactionPath = `/api/v1/transactions/${transactionId}?householdId=${householdId}`;
    const memberCorrection = await updateTransaction(apiRequest(transactionPath, memberId, {
      method: 'PATCH', body: JSON.stringify({ paymentMethod: 'pix' }),
    }), { params: Promise.resolve({ id: transactionId }) });
    expect(memberCorrection.status).toBe(403);
    const administratorCorrection = await updateTransaction(apiRequest(transactionPath, administratorId, {
      method: 'PATCH', body: JSON.stringify({ paymentMethod: 'pix' }),
    }), { params: Promise.resolve({ id: transactionId }) });
    expect(administratorCorrection.status).toBe(200);
    expect(await administratorCorrection.json()).toMatchObject({ paymentMethod: 'pix', status: 'paid' });

    const confirmedOpening = await confirmAccountOpening(apiRequest(openingPath, administratorId, {
      method: 'POST', headers: { 'idempotency-key': 'legacy-opening-confirmed' }, body: JSON.stringify(openingBody),
    }), { params: Promise.resolve({ id: accountId }) });
    expect(confirmedOpening.status).toBe(201);
    const posting = await setup.query<{ readonly amount_cents: string }>(
      "SELECT amount_cents::text FROM account_postings WHERE source_type = 'transaction' AND source_id = $1",
      [transactionId],
    );
    expect(posting.rows).toEqual([{ amount_cents: '-250' }]);
  });

  it('requires a valid bearer token and validates bounded resource requests', async () => {
    const unauthenticated = await listAccounts(apiRequest('/api/v1/accounts?householdId=10000000-0000-4000-8000-000000000001'));
    expect(unauthenticated.status).toBe(401);
    const invalid = await listAccounts(apiRequest('/api/v1/accounts?householdId=invalid', randomUUID()));
    expect(invalid.status).toBe(400);
  });

  it('returns only the authenticated user identity and active household memberships', async () => {
    const householdId = randomUUID();
    const householdMemberId = randomUUID();
    const administratorId = randomUUID();
    await setup.query('INSERT INTO households (id, name) VALUES ($1, $2)', [householdId, 'Sample session household']);
    await setup.query(
      "INSERT INTO household_members (household_id, user_id, role) VALUES ($1, $2, 'administrator'), ($1, $3, 'member')",
      [householdId, administratorId, householdMemberId],
    );
    const response = await getSession(apiRequest('/api/auth/session', administratorId));
    expect(response.status).toBe(200);
    const session = await response.json() as { readonly households: readonly { readonly id: string }[]; readonly user: { readonly id: string } };
    expect(session.user.id).toBe(administratorId);
    expect(session.households).toEqual([{ id: householdId, name: 'Sample session household' }]);
  });

  it('publishes an OpenAPI document for household resource routes', async () => {
    const response = getOpenApi();
    const document = await response.json() as {
      readonly openapi: string;
      readonly paths: Record<string, { readonly get?: { readonly parameters?: readonly { readonly name: string }[] } }>;
    };
    expect(document.openapi).toBe('3.1.0');
    expect(Object.keys(document.paths)).toEqual([
      '/accounts', '/accounts/{id}', '/accounts/{id}/opening', '/accounts/{id}/manual-movements', '/accounts/{id}/manual-movements/{movementId}/reverse', '/account-transfers', '/account-transfers/{id}', '/account-transfers/{id}/settle', '/account-transfers/{id}/reverse', '/categories', '/categories/{id}', '/income-sources', '/income-sources/{id}',
      '/transactions', '/transactions/{id}', '/transactions/{id}/settle', '/transactions/{id}/unsettle', '/transactions/{id}/confirm', '/transactions/{id}/cancel',
      '/food-budget', '/food-budget/sources', '/food-budget/sources/{id}', '/recurrences', '/recurrences/{id}', '/recurrences/{id}/occurrences',
      '/recurrences/{id}/occurrences/{occurrenceId}/audit',
      '/installment-plans', '/installment-plans/{id}', '/installment-plans/{id}/audit',
      '/installment-plans/{id}/cancel', '/installment-plans/{id}/installments/{occurrenceId}',
      '/vault', '/vault/movements/{id}/complete', '/vault/movements/{id}/cancel',
      '/vault/movements/{id}/reverse', '/vault/movements/{id}/remove', '/vault/movements/{id}/audit',
      '/fund-pix', '/fund-pix/{id}', '/fund-pix/{id}/repayments', '/fund-pix/{id}/repayments/{repaymentId}/reverse',
      '/fund-pix/{id}/cancel', '/fund-pix/{id}/remove', '/fund-pix/{id}/audit',
      '/investments', '/investments/opening', '/investments/movements',
      '/investments/movements/{id}/reverse', '/investments/movements/{id}/complete', '/investments/movements/{id}/audit',
      '/dashboard/monthly', '/monthly-close/preview', '/monthly-close/decisions', '/monthly-close/close',
      '/monthly-close/reopen', '/monthly-close/revisions', '/dashboard/annual',
    ]);
    const historyParameters = document.paths['/recurrences/{id}/occurrences']?.get?.parameters ?? [];
    expect(historyParameters.map((parameter) => parameter.name)).toEqual(['id', 'householdId', 'limit', 'cursorDate', 'cursorId']);
  });

  it('supports isolated account CRUD, administrator permissions, soft deletion, and audit', async () => {
    const householdId = randomUUID();
    const otherHouseholdId = randomUUID();
    const administratorId = randomUUID();
    const memberId = randomUUID();
    const otherUserId = randomUUID();
    await setup.query('INSERT INTO households (id, name) VALUES ($1, $2), ($3, $4)', [
      householdId, 'Sample account API household', otherHouseholdId, 'Sample isolated household',
    ]);
    await setup.query(
      "INSERT INTO household_members (household_id, user_id, role) VALUES ($1, $2, 'administrator'), ($1, $3, 'member'), ($4, $5, 'administrator')",
      [householdId, administratorId, memberId, otherHouseholdId, otherUserId],
    );

    const memberWrite = await createAccount(apiRequest('/api/v1/accounts', memberId, {
      method: 'POST', body: JSON.stringify({ householdId, name: 'Forbidden sample account', type: 'checking' }),
    }));
    expect(memberWrite.status).toBe(403);

    const invalidLegacyAmount = await createAccount(apiRequest('/api/v1/accounts', administratorId, {
      method: 'POST', body: JSON.stringify({ householdId, name: 'Undated amount', type: 'checking', openingBalanceCents: -250 }),
    }));
    expect(invalidLegacyAmount.status).toBe(400);

    const created = await createAccount(apiRequest('/api/v1/accounts', administratorId, {
      method: 'POST', body: JSON.stringify({ householdId, name: 'Sample API account', type: 'unclassified' }),
    }));
    expect(created.status).toBe(201);
    const account = await created.json() as { readonly id: string; readonly opening: unknown };
    expect(account.opening).toBeNull();

    const list = await listAccounts(apiRequest(`/api/v1/accounts?householdId=${householdId}`, memberId));
    expect(await list.json()).toMatchObject([{ id: account.id, name: 'Sample API account' }]);
    const hidden = await listAccounts(apiRequest(`/api/v1/accounts?householdId=${householdId}`, otherUserId));
    expect(hidden.status).toBe(404);

    const updated = await updateAccount(apiRequest(`/api/v1/accounts/${account.id}?householdId=${householdId}`, administratorId, {
      method: 'PATCH', body: JSON.stringify({ name: 'Updated sample account' }),
    }), { params: Promise.resolve({ id: account.id }) });
    expect(updated.status).toBe(200);
    expect(await updated.json()).toMatchObject({ name: 'Updated sample account' });

    const removed = await deleteAccount(apiRequest(`/api/v1/accounts/${account.id}?householdId=${householdId}`, administratorId, { method: 'DELETE' }), {
      params: Promise.resolve({ id: account.id }),
    });
    expect(removed.status, await removed.clone().text()).toBe(204);
    const audit = await setup.query<{ readonly count: string }>(
      "SELECT count(*) FROM audit_events WHERE entity_type = 'accounts' AND entity_id = $1",
      [account.id],
    );
    expect(Number(audit.rows[0]?.count)).toBe(3);
  });

  it('supports category hierarchy only inside the authorized household and soft deletion', async () => {
    const householdId = randomUUID();
    const otherHouseholdId = randomUUID();
    const administratorId = randomUUID();
    const otherUserId = randomUUID();
    await setup.query('INSERT INTO households (id, name) VALUES ($1, $2), ($3, $4)', [
      householdId, 'Sample category API household', otherHouseholdId, 'Sample category boundary',
    ]);
    await setup.query(
      "INSERT INTO household_members (household_id, user_id, role) VALUES ($1, $2, 'administrator'), ($3, $4, 'administrator')",
      [householdId, administratorId, otherHouseholdId, otherUserId],
    );
    const externalParent = await setup.query<{ readonly id: string }>(
      "INSERT INTO categories (household_id, name, type) VALUES ($1, 'Sample external parent', 'other') RETURNING id",
      [otherHouseholdId],
    );

    const created = await createCategory(apiRequest('/api/v1/categories', administratorId, {
      method: 'POST', body: JSON.stringify({ householdId, name: 'Sample parent', type: 'income' }),
    }));
    const parent = await created.json() as { readonly id: string };
    const childResponse = await createCategory(apiRequest('/api/v1/categories', administratorId, {
      method: 'POST', body: JSON.stringify({ householdId, name: 'Sample child', parentCategoryId: parent.id, type: 'different unclassified type' }),
    }));
    expect(childResponse.status).toBe(201);
    const child = await childResponse.json() as { readonly id: string };

    const crossHouseholdParent = await createCategory(apiRequest('/api/v1/categories', administratorId, {
      method: 'POST', body: JSON.stringify({ householdId, name: 'Invalid child', parentCategoryId: externalParent.rows[0]?.id, type: 'expense' }),
    }));
    expect(crossHouseholdParent.status).toBe(400);

    const updated = await updateCategory(apiRequest(`/api/v1/categories/${child.id}?householdId=${householdId}`, administratorId, {
      method: 'PATCH', body: JSON.stringify({ parentCategoryId: null }),
    }), { params: Promise.resolve({ id: child.id }) });
    expect(updated.status).toBe(200);

    const removed = await deleteCategory(apiRequest(`/api/v1/categories/${child.id}?householdId=${householdId}`, administratorId, { method: 'DELETE' }), {
      params: Promise.resolve({ id: child.id }),
    });
    expect(removed.status).toBe(204);
    const list = await listCategories(apiRequest(`/api/v1/categories?householdId=${householdId}`, administratorId));
    expect(await list.json()).toMatchObject([{ id: parent.id, name: 'Sample parent' }]);
  });

  it('stores household income configuration, limits participant edits to their owner, and audits changes', async () => {
    const householdId = randomUUID();
    const isolatedHouseholdId = randomUUID();
    const firstUserId = randomUUID();
    const secondUserId = randomUUID();
    const isolatedUserId = randomUUID();
    await setup.query('INSERT INTO households (id, name) VALUES ($1, $2), ($3, $4)', [
      householdId, 'Sample income household', isolatedHouseholdId, 'Sample isolated income household',
    ]);
    await setup.query(
      "INSERT INTO household_members (household_id, user_id, role) VALUES ($1, $2, 'administrator'), ($1, $3, 'member'), ($4, $5, 'administrator')",
      [householdId, firstUserId, secondUserId, isolatedHouseholdId, isolatedUserId],
    );

    const firstCreated = await createIncomeSource(apiRequest('/api/v1/income-sources', firstUserId, {
      method: 'POST', body: JSON.stringify({ householdId, name: 'Sample first participant', sourceKind: 'participant', participantUserId: firstUserId, category: 'PF', monthlyNetAmountCents: 450_000, thirteenthNetAmountCents: 450_000 }),
    }));
    expect(firstCreated.status).toBe(201);
    const firstSource = await firstCreated.json() as { readonly id: string };

    const companyCreated = await createIncomeSource(apiRequest('/api/v1/income-sources', secondUserId, {
      method: 'POST', body: JSON.stringify({ householdId, name: 'Sample company', sourceKind: 'company', category: 'PJ', monthlyNetAmountCents: 0 }),
    }));
    expect(companyCreated.status).toBe(201);
    const companySource = await companyCreated.json() as { readonly id: string };

    const wrongOwner = await createIncomeSource(apiRequest('/api/v1/income-sources', secondUserId, {
      method: 'POST', body: JSON.stringify({ householdId, name: 'Sample impersonated source', sourceKind: 'participant', participantUserId: firstUserId, category: 'PF', monthlyNetAmountCents: 1, thirteenthNetAmountCents: 1 }),
    }));
    expect(wrongOwner.status).toBe(400);

    const forbiddenEdit = await updateIncomeSource(apiRequest(`/api/v1/income-sources/${firstSource.id}?householdId=${householdId}`, secondUserId, {
      method: 'PATCH', body: JSON.stringify({ monthlyNetAmountCents: 900_000 }),
    }), { params: Promise.resolve({ id: firstSource.id }) });
    expect(forbiddenEdit.status).toBe(404);

    const visible = await listIncomeSources(apiRequest(`/api/v1/income-sources?householdId=${householdId}`, secondUserId));
    expect(await visible.json()).toMatchObject([
      { id: firstSource.id, category: 'PF', monthlyNetAmountCents: 450_000 },
      { category: 'PJ', monthlyNetAmountCents: 0, thirteenthNetAmountCents: null },
    ]);
    const transactionCount = await setup.query<{ readonly count: string }>(
      'SELECT count(*) FROM transactions WHERE household_id = $1', [householdId],
    );
    expect(Number(transactionCount.rows[0]?.count)).toBe(0);
    expect((await listIncomeSources(apiRequest(`/api/v1/income-sources?householdId=${householdId}`, isolatedUserId))).status).toBe(404);

    const updated = await updateIncomeSource(apiRequest(`/api/v1/income-sources/${firstSource.id}?householdId=${householdId}`, firstUserId, {
      method: 'PATCH', body: JSON.stringify({ thirteenthNetAmountCents: 475_000 }),
    }), { params: Promise.resolve({ id: firstSource.id }) });
    expect(updated.status).toBe(200);
    expect(await updated.json()).toMatchObject({ thirteenthNetAmountCents: 475_000 });

    const automaticParticipant = await updateIncomeSource(apiRequest(`/api/v1/income-sources/${firstSource.id}?householdId=${householdId}`, firstUserId, {
      method: 'PATCH', body: JSON.stringify({ monthlyGrossAmountCents: 500_000, monthlyDeductionsAmountCents: 55_000, monthlyDeductionItems: [{ title: 'Income tax', amountCents: 45_000 }, { title: 'Health plan', amountCents: 10_000 }], netCalculationMode: 'gross_minus_deductions' }),
    }), { params: Promise.resolve({ id: firstSource.id }) });
    expect(automaticParticipant.status).toBe(200);
    expect(await automaticParticipant.json()).toMatchObject({ monthlyNetAmountCents: 445_000, netCalculationMode: 'gross_minus_deductions', monthlyDeductionItems: [{ title: 'Income tax', amountCents: 45_000 }, { title: 'Health plan', amountCents: 10_000 }] });

    const automaticCompany = await updateIncomeSource(apiRequest(`/api/v1/income-sources/${companySource.id}?householdId=${householdId}`, secondUserId, {
      method: 'PATCH', body: JSON.stringify({ monthlyGrossAmountCents: 1_000_000, monthlyDeductionsAmountCents: 100_000, netCalculationMode: 'gross_minus_deductions' }),
    }), { params: Promise.resolve({ id: companySource.id }) });
    expect(automaticCompany.status).toBe(200);
    expect(await automaticCompany.json()).toMatchObject({ monthlyNetAmountCents: 900_000, netCalculationMode: 'gross_minus_deductions' });

    const invalidAutomaticCompany = await updateIncomeSource(apiRequest(`/api/v1/income-sources/${companySource.id}?householdId=${householdId}`, secondUserId, {
      method: 'PATCH', body: JSON.stringify({ monthlyDeductionsAmountCents: 1_100_000 }),
    }), { params: Promise.resolve({ id: companySource.id }) });
    expect(invalidAutomaticCompany.status).toBe(400);
    const removed = await deleteIncomeSource(apiRequest(`/api/v1/income-sources/${firstSource.id}?householdId=${householdId}`, firstUserId, { method: 'DELETE' }), {
      params: Promise.resolve({ id: firstSource.id }),
    });
    expect(removed.status).toBe(204);
    expect(await listIncomeSources(apiRequest(`/api/v1/income-sources?householdId=${householdId}`, firstUserId)).then((response) => response.json())).toMatchObject([
      { category: 'PJ', monthlyNetAmountCents: 900_000 },
    ]);
    const audit = await setup.query<{ readonly count: string }>(
      "SELECT count(*) FROM audit_events WHERE entity_type = 'household_income_sources'",
    );
    expect(Number(audit.rows[0]?.count)).toBe(6);
  });

  it('credits configured monthly income to accounts and transfers linked PJ salaries only once', async () => {
    const householdId = randomUUID();
    const amandaId = randomUUID();
    const lucasId = randomUUID();
    await setup.query('INSERT INTO households (id, name) VALUES ($1, $2)', [householdId, 'Monthly salary credits']);
    await setup.query(
      "INSERT INTO household_members (household_id, user_id, role) VALUES ($1, $2, 'administrator'), ($1, $3, 'member')",
      [householdId, amandaId, lucasId],
    );
    const targetDate = brazilToday();
    const creditDay = Math.max(1, Number(targetDate.slice(8)) - 1);
    const companyAccountId = await createVerifiedAssetAccount(householdId, previousDate(targetDate));
    const amandaAccountId = await createVerifiedAssetAccount(householdId, previousDate(targetDate));
    const lucasAccountId = await createVerifiedAssetAccount(householdId, previousDate(targetDate));
    const companyResponse = await createIncomeSource(apiRequest('/api/v1/income-sources', lucasId, {
      method: 'POST', body: JSON.stringify({ householdId, name: 'Bedatty Engineering', sourceKind: 'company', category: 'PJ', monthlyNetAmountCents: 1_731_000, accountId: companyAccountId, monthlyCreditDay: creditDay }),
    }));
    expect(companyResponse.status).toBe(201);
    const company = await companyResponse.json() as { readonly id: string; readonly automaticCreditStartDate: string; readonly monthlyCreditDay: number };
    expect(company.monthlyCreditDay).toBe(creditDay);
    const monthStart = `${brazilToday().slice(0, 7)}-01`;
    const nextMonthDate = new Date(`${monthStart}T12:00:00-03:00`);
    nextMonthDate.setMonth(nextMonthDate.getMonth() + 1);
    const expectedStart = `${nextMonthDate.getFullYear()}-${String(nextMonthDate.getMonth() + 1).padStart(2, '0')}-01`;
    expect(company.automaticCreditStartDate).toBe(expectedStart);

    const lucasResponse = await createIncomeSource(apiRequest('/api/v1/income-sources', lucasId, {
      method: 'POST', body: JSON.stringify({ householdId, name: 'Lucas Bedatty', sourceKind: 'participant', participantUserId: lucasId, category: 'PF', monthlyNetAmountCents: 445_000, thirteenthNetAmountCents: 0, payingCompanySourceId: company.id, accountId: lucasAccountId, monthlyCreditDay: creditDay }),
    }));
    expect(lucasResponse.status).toBe(201);
    const lucas = await lucasResponse.json() as { readonly id: string };
    const amandaResponse = await createIncomeSource(apiRequest('/api/v1/income-sources', amandaId, {
      method: 'POST', body: JSON.stringify({ householdId, name: 'Amanda Bedatty', sourceKind: 'participant', participantUserId: amandaId, category: 'PF', monthlyNetAmountCents: 162_100, thirteenthNetAmountCents: 0, accountId: amandaAccountId, monthlyCreditDay: creditDay }),
    }));
    expect(amandaResponse.status).toBe(201);
    const amanda = await amandaResponse.json() as { readonly id: string };

    await setup.query(
      'UPDATE household_income_sources SET automatic_credit_start_date = $2::date WHERE household_id = $1 AND id = ANY($3::uuid[])',
      [householdId, monthStart, [company.id, lucas.id, amanda.id]],
    );
    const firstRun = await setup.query<{ readonly generated: number }>(
      'SELECT public.process_monthly_income_sources($1::date) AS generated', [targetDate],
    );
    expect(Number(firstRun.rows[0]?.generated)).toBe(3);
    const secondRun = await setup.query<{ readonly generated: number }>(
      'SELECT public.process_monthly_income_sources($1::date) AS generated', [targetDate],
    );
    expect(Number(secondRun.rows[0]?.generated)).toBe(0);

    const balances = await setup.query<{ readonly account_id: string; readonly balance_cents: string }>(
      `SELECT account_id, sum(amount_cents)::text AS balance_cents FROM account_postings
       WHERE household_id = $1 AND account_id = ANY($2::uuid[]) GROUP BY account_id`,
      [householdId, [companyAccountId, lucasAccountId, amandaAccountId]],
    );
    expect(Object.fromEntries(balances.rows.map((row) => [row.account_id, Number(row.balance_cents)]))).toEqual({
      [companyAccountId]: 1_286_000,
      [lucasAccountId]: 445_000,
      [amandaAccountId]: 162_100,
    });
    const transferCount = await setup.query<{ readonly count: string }>(
      'SELECT count(*)::text AS count FROM account_transfers WHERE household_id = $1', [householdId],
    );
    expect(Number(transferCount.rows[0]?.count)).toBe(1);
    const scheduledDate = `${monthStart.slice(0, 8)}${String(creditDay).padStart(2, '0')}`;
    const incomeDates = await setup.query<{ readonly due_date: string; readonly settled_date: string }>(
      `SELECT transaction.due_date::text, (transaction.settled_at AT TIME ZONE 'America/Sao_Paulo')::date::text AS settled_date
       FROM income_source_monthly_credits AS credit JOIN transactions AS transaction
         ON transaction.household_id = credit.household_id AND transaction.id = credit.transaction_id
       WHERE credit.household_id = $1 ORDER BY transaction.description`, [householdId],
    );
    expect(incomeDates.rows).toHaveLength(2);
    expect(incomeDates.rows).toEqual(expect.arrayContaining([{ due_date: scheduledDate, settled_date: targetDate }, { due_date: scheduledDate, settled_date: targetDate }]));
    const transferDates = await setup.query<{ readonly effective_date: string }>(
      'SELECT effective_date::text FROM account_transfers WHERE household_id = $1', [householdId],
    );
    expect(transferDates.rows).toEqual([{ effective_date: targetDate }]);
    await setup.query(
      `INSERT INTO transactions (household_id, type, description, amount_cents, accounting_period, status, responsible_party)
       VALUES ($1, 'income', 'Manual extra income', 500, $2::date, 'pending', 'shared')`,
      [householdId, monthStart],
    );
    const transactions = await listTransactions(apiRequest(`/api/v1/transactions?householdId=${householdId}&competence=${monthStart.slice(0, 7)}`, lucasId));
    const transactionRows = await transactions.json() as readonly { readonly id: string; readonly description: string; readonly source: string; readonly accountId: string; readonly amountCents: number; readonly status: string }[];
    expect(transactionRows).toEqual([expect.objectContaining({ description: 'Manual extra income', source: 'manual' })]);
    const generatedCompanyIncome = await setup.query<{ readonly id: string }>(
      `SELECT transaction.id FROM income_source_monthly_credits AS credit
       JOIN transactions AS transaction ON transaction.household_id = credit.household_id AND transaction.id = credit.transaction_id
       WHERE credit.household_id = $1 AND credit.source_id = $2`, [householdId, company.id],
    );
    expect(generatedCompanyIncome.rows).toHaveLength(1);
    const forbiddenEdit = await updateTransaction(apiRequest(`/api/v1/transactions/${generatedCompanyIncome.rows[0]!.id}?householdId=${householdId}`, lucasId, {
      method: 'PATCH', headers: { 'idempotency-key': 'edit-automatic-income' }, body: JSON.stringify({ amountCents: 1 }),
    }), { params: Promise.resolve({ id: generatedCompanyIncome.rows[0]!.id }) });
    expect(forbiddenEdit.status).toBe(409);
    const forbiddenRemoval = await deleteTransaction(apiRequest(`/api/v1/transactions/${generatedCompanyIncome.rows[0]!.id}?householdId=${householdId}`, lucasId, {
      method: 'DELETE', headers: { 'idempotency-key': 'remove-automatic-income' },
    }), { params: Promise.resolve({ id: generatedCompanyIncome.rows[0]!.id }) });
    expect(forbiddenRemoval.status).toBe(409);
  });

  it('creates, filters, updates, settles, cancels, and soft-deletes ordinary transactions with idempotency', async () => {
    const householdId = randomUUID();
    const administratorId = randomUUID();
    const memberId = randomUUID();
    const accountId = randomUUID();
    const categoryId = randomUUID();
    await setup.query('INSERT INTO households (id, name) VALUES ($1, $2)', [householdId, 'Sample transaction household']);
    await setup.query(
      "INSERT INTO household_members (household_id, user_id, role) VALUES ($1, $2, 'administrator'), ($1, $3, 'member')",
      [householdId, administratorId, memberId],
    );
    await setup.query(
      'INSERT INTO accounts (id, household_id, name, type) VALUES ($1, $2, $3, $4)',
      [accountId, householdId, 'Sample transaction account', 'checking'],
    );
    await confirmFixtureAssetAccount(householdId, accountId);
    await setup.query(
      'INSERT INTO categories (id, household_id, name, type) VALUES ($1, $2, $3, $4)',
      [categoryId, householdId, 'Sample transaction category', 'expense'],
    );

    const transactionBody = {
      householdId,
      description: 'Sample overdue expense',
      type: 'expense',
      amountCents: 7300,
      competence: '2026-01',
      dueDate: '2000-01-01',
      status: 'pending',
      responsibleParty: 'shared',
      accountId,
      categoryId,
    };
    const createRequest = () => apiRequest('/api/v1/transactions', memberId, {
      method: 'POST', headers: { 'idempotency-key': 'sample-create-one' }, body: JSON.stringify(transactionBody),
    });
    const created = await createTransaction(createRequest());
    expect(created.status).toBe(201);
    const transaction = await created.json() as { readonly id: string; readonly status: string };
    expect(transaction.status).toBe('pending');

    const concurrentRepeats = await Promise.all([createTransaction(createRequest()), createTransaction(createRequest())]);
    expect(concurrentRepeats.map((response) => response.status)).toEqual([201, 201]);
    for (const repeated of concurrentRepeats) expect(await repeated.json()).toMatchObject({ id: transaction.id });
    const conflict = await createTransaction(apiRequest('/api/v1/transactions', memberId, {
      method: 'POST', headers: { 'idempotency-key': 'sample-create-one' },
      body: JSON.stringify({ ...transactionBody, amountCents: 7400 }),
    }));
    expect(conflict.status).toBe(409);

    const overdue = await listTransactions(apiRequest(`/api/v1/transactions?householdId=${householdId}&status=pending&competence=2026-01&responsibleParty=shared`, memberId));
    expect(await overdue.json()).toMatchObject([{ id: transaction.id, status: 'pending' }]);
    const filteredTotal = await listTransactions(apiRequest(`/api/v1/transactions?householdId=${householdId}&status=pending&competence=2026-01&accountId=${accountId}`, memberId));
    expect(filteredTotal.headers.get('x-total-amount-cents')).toBe('7300');
    const unsupported = await createTransaction(apiRequest('/api/v1/transactions', administratorId, {
      method: 'POST', body: JSON.stringify({ ...transactionBody, type: 'transfer', paymentMethod: null }),
    }));
    expect(unsupported.status).toBe(400);
    const pixOutflow = await createTransaction(apiRequest('/api/v1/transactions', memberId, {
      method: 'POST', headers: { 'idempotency-key': 'sample-pix-outflow' },
      body: JSON.stringify({ ...transactionBody, description: 'Sample Pix outflow', type: 'transfer', paymentMethod: 'pix', categoryId: null }),
    }));
    expect(pixOutflow.status).toBe(201);
    const pixOutflowRecord = await pixOutflow.json() as { readonly id: string };
    expect(pixOutflowRecord).toMatchObject({ type: 'transfer', paymentMethod: 'pix', categoryId: null });
    const invalidPixMethodUpdate = await updateTransaction(apiRequest(
      `/api/v1/transactions/${pixOutflowRecord.id}?householdId=${householdId}`, memberId,
      { method: 'PATCH', body: JSON.stringify({ paymentMethod: 'credit_card' }) },
    ), { params: Promise.resolve({ id: pixOutflowRecord.id }) });
    expect(invalidPixMethodUpdate.status).toBe(400);
    const pixFiltered = await listTransactions(apiRequest(
      `/api/v1/transactions?householdId=${householdId}&paymentMethod=pix`, memberId,
    ));
    expect(await pixFiltered.json()).toMatchObject([{ id: pixOutflowRecord.id, paymentMethod: 'pix' }]);

    const updated = await updateTransaction(apiRequest(`/api/v1/transactions/${transaction.id}?householdId=${householdId}`, memberId, {
      method: 'PATCH', body: JSON.stringify({ description: 'Sample adjusted description', paymentMethod: 'pix' }),
    }), { params: Promise.resolve({ id: transaction.id }) });
    expect(updated.status).toBe(200);

    const settledAt = new Date().toISOString();
    const settled = await settleTransaction(apiRequest(`/api/v1/transactions/${transaction.id}/settle?householdId=${householdId}`, memberId, {
      method: 'POST', body: JSON.stringify({ settledAt }),
    }), { params: Promise.resolve({ id: transaction.id }) });
    expect(settled.status).toBe(200);
    expect(await settled.json()).toMatchObject({ status: 'paid', settledAt, paymentMethod: 'pix' });

    const reopened = await undoTransactionSettlement(apiRequest(`/api/v1/transactions/${transaction.id}/unsettle?householdId=${householdId}`, memberId, {
      method: 'POST', headers: { 'idempotency-key': 'sample-undo-settlement' },
    }), { params: Promise.resolve({ id: transaction.id }) });
    expect(reopened.status).toBe(200);
    expect(await reopened.json()).toMatchObject({ id: transaction.id, status: 'pending', settledAt: null });
    const activePosting = await setup.query<{ readonly count: string }>(
      `SELECT count(*)::text AS count FROM account_postings posting
       WHERE posting.household_id = $1 AND posting.source_type = 'transaction' AND posting.source_id = $2
         AND posting.reversal_of IS NULL
         AND NOT EXISTS (SELECT 1 FROM account_postings reversal WHERE reversal.reversal_of = posting.id)`,
      [householdId, transaction.id],
    );
    expect(activePosting.rows[0]?.count).toBe('0');

    const futureSettledAt = `${nextDate(brazilToday())}T12:00:00.000Z`;
    const rejectedFuturePaid = await createTransaction(apiRequest('/api/v1/transactions', memberId, {
      method: 'POST', body: JSON.stringify({ ...transactionBody, description: 'Future paid transaction', status: 'paid', settledAt: futureSettledAt }),
    }));
    expect(rejectedFuturePaid.status).toBe(400);
    const futureSettleCandidate = await createTransaction(apiRequest('/api/v1/transactions', memberId, {
      method: 'POST', body: JSON.stringify({ ...transactionBody, description: 'Future settlement candidate' }),
    }));
    const futureSettleId = (await futureSettleCandidate.json() as { readonly id: string }).id;
    const rejectedFutureSettlement = await settleTransaction(apiRequest(
      `/api/v1/transactions/${futureSettleId}/settle?householdId=${householdId}`, memberId,
      { method: 'POST', body: JSON.stringify({ settledAt: futureSettledAt }) },
    ), { params: Promise.resolve({ id: futureSettleId }) });
    expect(rejectedFutureSettlement.status).toBe(400);
    const futureCandidateStatus = await setup.query<{ readonly status: string }>('SELECT status FROM transactions WHERE id = $1', [futureSettleId]);
    expect(futureCandidateStatus.rows).toEqual([{ status: 'pending' }]);
    expect(await deleteTransaction(apiRequest(
      `/api/v1/transactions/${futureSettleId}?householdId=${householdId}`, memberId, { method: 'DELETE' },
    ), { params: Promise.resolve({ id: futureSettleId }) })).toHaveProperty('status', 204);

    const missingAccount = await createTransaction(apiRequest('/api/v1/transactions', memberId, {
      method: 'POST', body: JSON.stringify({ ...transactionBody, description: 'No settlement account', accountId: null }),
    }));
    expect(missingAccount.status).toBe(201);
    const missingAccountId = (await missingAccount.json() as { readonly id: string }).id;
    const rejectedSettlement = await settleTransaction(apiRequest(
      `/api/v1/transactions/${missingAccountId}/settle?householdId=${householdId}`, memberId,
      { method: 'POST', body: JSON.stringify({ settledAt }) },
    ), { params: Promise.resolve({ id: missingAccountId }) });
    expect(rejectedSettlement.status).toBe(400);
    const stillPending = await setup.query<{ readonly status: string }>('SELECT status FROM transactions WHERE id = $1', [missingAccountId]);
    expect(stillPending.rows).toEqual([{ status: 'pending' }]);
    const settledWithChosenAccount = await settleTransaction(apiRequest(
      `/api/v1/transactions/${missingAccountId}/settle?householdId=${householdId}`, memberId,
      { method: 'POST', body: JSON.stringify({ settledAt, accountId }) },
    ), { params: Promise.resolve({ id: missingAccountId }) });
    expect(settledWithChosenAccount.status).toBe(200);
    expect(await settledWithChosenAccount.json()).toMatchObject({ status: 'paid', accountId });
    expect((await deleteTransaction(apiRequest(
      `/api/v1/transactions/${missingAccountId}?householdId=${householdId}`, memberId,
      { method: 'DELETE' },
    ), { params: Promise.resolve({ id: missingAccountId }) })).status).toBe(204);

    const cancelledCreation = await createTransaction(apiRequest('/api/v1/transactions', administratorId, {
      method: 'POST', body: JSON.stringify({ ...transactionBody, description: 'Sample cancellation case', status: 'planned', paymentMethod: 'other' }),
    }));
    const cancellationTarget = await cancelledCreation.json() as { readonly id: string };
    const cancelled = await cancelTransaction(apiRequest(`/api/v1/transactions/${cancellationTarget.id}/cancel?householdId=${householdId}`, administratorId, { method: 'POST' }), {
      params: Promise.resolve({ id: cancellationTarget.id }),
    });
    expect(cancelled.status).toBe(200);
    expect(await cancelled.json()).toMatchObject({ status: 'cancelled', paymentMethod: 'other' });

    const removed = await deleteTransaction(apiRequest(`/api/v1/transactions/${transaction.id}?householdId=${householdId}`, memberId, { method: 'DELETE' }), {
      params: Promise.resolve({ id: transaction.id }),
    });
    expect(removed.status).toBe(204);
    await deleteTransaction(apiRequest(`/api/v1/transactions/${pixOutflowRecord.id}?householdId=${householdId}`, memberId, { method: 'DELETE' }), {
      params: Promise.resolve({ id: pixOutflowRecord.id }),
    });
    const visible = await listTransactions(apiRequest(`/api/v1/transactions?householdId=${householdId}`, memberId));
    expect(await visible.json()).toMatchObject([{ id: cancellationTarget.id }]);
    const audit = await setup.query<{ readonly count: string }>(
      "SELECT count(*) FROM audit_events WHERE entity_type = 'transactions' AND entity_id = $1",
      [transaction.id],
    );
    expect(Number(audit.rows[0]?.count)).toBe(5);
  });
});

describe('monthly close preview API', () => {
  it('counts paid transfer legs before each account opening in account and monthly balances', async () => {
    const householdId = randomUUID();
    const memberId = randomUUID();
    await setup.query("INSERT INTO households (id, name) VALUES ($1, 'Pre-opening transfer household')", [householdId]);
    await setup.query("INSERT INTO household_members (household_id, user_id, role) VALUES ($1, $2, 'member')", [householdId, memberId]);
    const sourceId = await createVerifiedAssetAccount(householdId, '2026-08-10');
    const destinationId = await createVerifiedAssetAccount(householdId, '2026-08-20');
    await setup.query(
      `INSERT INTO account_transfers (household_id, kind, description, amount_cents, competence, effective_date,
         status, source_account_id, destination_account_id)
       VALUES ($1, 'asset_transfer', 'Before both openings', 250, DATE '2026-08-01', DATE '2026-08-05', 'paid', $2, $3)`,
      [householdId, sourceId, destinationId],
    );

    const listed = await listAccounts(apiRequest(`/api/v1/accounts?householdId=${householdId}`, memberId));
    const listedAccounts = await listed.json() as readonly { id: string; currentBalanceCents: number }[];
    expect(listedAccounts.find(({ id }) => id === sourceId)?.currentBalanceCents).toBe(-250);
    expect(listedAccounts.find(({ id }) => id === destinationId)?.currentBalanceCents).toBe(250);

    const response = await getMonthlyClosePreview(apiRequest(
      `/api/v1/monthly-close/preview?householdId=${householdId}&competence=2026-08`, memberId,
    ));
    expect(response.status).toBe(200);
    const preview = await response.json() as { accounts: readonly { id: string; balanceCents: number | null }[] };
    expect(preview.accounts.find(({ id }) => id === sourceId)?.balanceCents).toBe(-250);
    expect(preview.accounts.find(({ id }) => id === destinationId)?.balanceCents).toBe(250);
  });

  it('exposes payment methods and active account metadata without omitting archived balances', async () => {
    const householdId = randomUUID();
    const memberId = randomUUID();
    await setup.query("INSERT INTO households (id, name) VALUES ($1, 'Payment eligibility household')", [householdId]);
    await setup.query("INSERT INTO household_members (household_id, user_id, role) VALUES ($1, $2, 'member')", [householdId, memberId]);
    const activeId = await createVerifiedAssetAccount(householdId);
    const inactiveId = await createVerifiedAssetAccount(householdId);
    const archivedId = await createVerifiedAssetAccount(householdId);
    await setup.query('UPDATE accounts SET active = false WHERE id = $1', [inactiveId]);
    await setup.query('UPDATE accounts SET deleted_at = now() WHERE id = $1', [archivedId]);
    await setup.query(`INSERT INTO transactions (household_id, type, description, amount_cents,
      accounting_period, status, responsible_party, account_id, payment_method)
      VALUES ($1, 'expense', 'Card purchase', 100, DATE '2026-08-01', 'pending', 'shared', $2, 'credit_card'),
             ($1, 'expense', 'Unspecified method', 200, DATE '2026-08-01', 'pending', 'shared', $2, NULL)`, [householdId, activeId]);
    const response = await getMonthlyClosePreview(apiRequest(
      `/api/v1/monthly-close/preview?householdId=${householdId}&competence=2026-08`, memberId));
    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({
      accounts: expect.arrayContaining([
        expect.objectContaining({ id: activeId, active: true, deleted: false }),
        expect.objectContaining({ id: inactiveId, active: false, deleted: false, balanceCents: 0 }),
        expect.objectContaining({ id: archivedId, active: true, deleted: true, balanceCents: 0 }),
      ]),
      ordinary: { statuses: { pending: { items: expect.arrayContaining([
        expect.objectContaining({ description: 'Card purchase', paymentMethod: 'credit_card' }),
        expect.objectContaining({ description: 'Unspecified method', paymentMethod: null }),
      ]) } } },
    });
  });

  it('excludes carried sources from close blockers and status buckets', async () => {
    const householdId = randomUUID();
    const memberId = randomUUID();
    await setup.query("INSERT INTO households (id, name) VALUES ($1, 'Carried preview household')", [householdId]);
    await setup.query("INSERT INTO household_members (household_id, user_id, role) VALUES ($1, $2, 'member')", [householdId, memberId]);
    const source = await setup.query<{ id: string }>(
      `INSERT INTO transactions (household_id, type, description, amount_cents, accounting_period,
         due_date, status, responsible_party) VALUES ($1, 'expense', 'Carried expense', 325,
         DATE '2026-08-01', DATE '2026-08-20', 'planned', 'shared') RETURNING id`, [householdId],
    );
    const child = await setup.query<{ id: string }>(
      `INSERT INTO transactions (household_id, type, description, amount_cents, accounting_period,
         due_date, status, responsible_party) VALUES ($1, 'expense', 'Carried expense', 325,
         DATE '2026-09-01', DATE '2026-08-20', 'planned', 'shared') RETURNING id`, [householdId],
    );
    await setup.query("UPDATE transactions SET status = 'carried_over' WHERE id = $1", [source.rows[0]!.id]);
    await setup.query(
      `INSERT INTO transaction_carryovers (household_id, source_transaction_id, child_transaction_id,
         destination_competence, original_status, original_due_date, amount_cents, actor_user_id)
       VALUES ($1, $2, $3, DATE '2026-09-01', 'planned', DATE '2026-08-20', 325, $4)`,
      [householdId, source.rows[0]!.id, child.rows[0]!.id, memberId],
    );
    const response = await getMonthlyClosePreview(apiRequest(
      `/api/v1/monthly-close/preview?householdId=${householdId}&competence=2026-08`, memberId,
    ));
    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({
      canClose: true,
      blockers: [],
      ordinary: { totalExpenseCents: 0, statuses: {
        paid: { count: 0 }, cancelled: { count: 0 }, planned: { count: 0 }, pending: { count: 0 },
      } },
    });
  });

  it('reports verified balances, every ordinary status, account blockers, and unlinked paid legacy rows', async () => {
    const householdId = randomUUID();
    const memberId = randomUUID();
    const otherHouseholdId = randomUUID();
    await setup.query('INSERT INTO households (id, name) VALUES ($1, $2), ($3, $4)', [householdId, 'Close preview household', otherHouseholdId, 'Other close household']);
    await setup.query("INSERT INTO household_members (household_id, user_id, role) VALUES ($1, $2, 'member')", [householdId, memberId]);
    const verifiedId = await createVerifiedAssetAccount(householdId);
    const unclassified = await setup.query<{ id: string }>("INSERT INTO accounts (household_id, name, type) VALUES ($1, 'Unclassified', 'checking') RETURNING id", [householdId]);
    const unconfirmed = await setup.query<{ id: string }>("INSERT INTO accounts (household_id, name, type, balance_class) VALUES ($1, 'Unconfirmed', 'checking', 'asset') RETURNING id", [householdId]);
    const later = await setup.query<{ id: string }>("INSERT INTO accounts (household_id, name, type, balance_class) VALUES ($1, 'Later opening', 'checking', 'asset') RETURNING id", [householdId]);
    await setup.query("INSERT INTO account_opening_snapshots (household_id, account_id, balance_cents, as_of_date, actor_user_id) VALUES ($1, $2, 70, DATE '2026-09-01', $3)", [householdId, later.rows[0]!.id, memberId]);
    await setup.query("INSERT INTO food_budgets (household_id, competence, limit_cents) VALUES ($1, DATE '2026-08-01', 1000)", [householdId]);
    const food = await setup.query<{ id: string }>("INSERT INTO categories (household_id, name, type) VALUES ($1, 'Food', 'expense') RETURNING id", [householdId]);
    const addTransaction = async (type: 'income' | 'expense', status: 'paid' | 'cancelled' | 'planned' | 'pending', amount: number, accountId: string | null, categoryId: string | null = null) => {
      const result = await setup.query<{ id: string }>(
        `INSERT INTO transactions (household_id, type, description, amount_cents, accounting_period, settled_at, status, responsible_party, account_id, category_id)
         VALUES ($1, $2, $3, $4, DATE '2026-08-01', $5, $6, 'shared', $7, $8) RETURNING id`,
        [householdId, type, `Synthetic ${status} ${type}`, amount, status === 'paid' ? '2026-08-31T12:00:00Z' : null, status, accountId, categoryId],
      );
      return result.rows[0]!.id;
    };
    await addTransaction('income', 'paid', 500, verifiedId);
    await addTransaction('expense', 'paid', 200, verifiedId, food.rows[0]!.id);
    await addTransaction('expense', 'cancelled', 90, null);
    await addTransaction('income', 'planned', 70, null);
    await addTransaction('expense', 'pending', 80, null);
    let legacyId: string;
    await setup.query("SET session_replication_role = replica");
    try { legacyId = await addTransaction('expense', 'paid', 30, null); }
    finally { await setup.query("SET session_replication_role = origin"); }
    const sourceId = randomUUID();
    const posting = await setup.query<{ id: string }>(
      `INSERT INTO account_postings (household_id, account_id, source_type, source_id, source_revision, competence, effective_date, amount_cents)
       VALUES ($1, $2, 'account_adjustment', $3, 1, DATE '2026-08-01', DATE '2026-08-31', 40) RETURNING id`,
      [householdId, verifiedId, sourceId],
    );
    await setup.query(
      `INSERT INTO account_postings (household_id, account_id, source_type, source_id, source_revision, competence, effective_date, amount_cents, reversal_of)
       VALUES ($1, $2, 'account_adjustment', $3, 2, DATE '2026-08-01', DATE '2026-08-31', -40, $4)`,
      [householdId, verifiedId, sourceId, posting.rows[0]!.id],
    );
    const path = `/api/v1/monthly-close/preview?householdId=${householdId}&competence=2026-08`;
    expect((await getMonthlyClosePreview(apiRequest(path))).status).toBe(401);
    expect((await getMonthlyClosePreview(apiRequest(path.replace(householdId, otherHouseholdId), memberId))).status).toBe(404);
    expect((await getMonthlyClosePreview(apiRequest(`${path}&competence=2026-09`, memberId))).status).toBe(400);
    const response = await getMonthlyClosePreview(apiRequest(path, memberId));
    expect(response.status).toBe(200);
    const preview = await response.json() as Record<string, unknown>;
    expect(preview).toMatchObject({
      canClose: false,
      ordinary: { totalIncomeCents: 500, totalExpenseCents: 230, resultCents: 270,
        statuses: { paid: { count: 3 }, cancelled: { count: 1 }, planned: { count: 1 }, pending: { count: 1 } } },
      food: { limitCents: 1000, paidConsumptionCents: 200, rollsOver: false },
      stocks: { vaultBalanceCents: 0, loanOutstandingPrincipalCents: 0, investmentBalanceCents: 0 },
    });
    expect(preview['accounts']).toEqual(expect.arrayContaining([
      expect.objectContaining({ id: verifiedId, balanceCents: 300, blocker: null,
        opening: expect.objectContaining({ id: expect.any(String), asOfDate: '2020-01-01', balanceCents: 0 }) }),
      expect.objectContaining({ id: unclassified.rows[0]!.id, balanceCents: null, blocker: 'unclassified' }),
      expect.objectContaining({ id: unconfirmed.rows[0]!.id, balanceCents: null, blocker: 'unconfirmed' }),
      expect.objectContaining({ id: later.rows[0]!.id, balanceCents: null, blocker: 'opening_after_period' }),
    ]));
    expect(preview['blockers']).toEqual(expect.arrayContaining([
      { kind: 'account_unclassified', accountId: unclassified.rows[0]!.id },
      { kind: 'account_unconfirmed', accountId: unconfirmed.rows[0]!.id },
      { kind: 'account_opening_after_period', accountId: later.rows[0]!.id },
      { kind: 'legacy_paid_without_account', transactionId: legacyId! },
      expect.objectContaining({ kind: 'planned' }),
      expect.objectContaining({ kind: 'pending' }),
    ]));
    const dashboard = await (await getMonthlyDashboard(apiRequest(path.replace('/monthly-close/preview', '/dashboard/monthly'), memberId))).json() as { totalIncomeCents: number; totalExpenseCents: number; resultCents: number };
    expect(preview['ordinary']).toMatchObject({
      totalIncomeCents: dashboard.totalIncomeCents,
      totalExpenseCents: dashboard.totalExpenseCents,
      resultCents: dashboard.resultCents,
    });
    const carried = await (await getMonthlyClosePreview(apiRequest(path.replace('2026-08', '2026-09'), memberId))).json() as { accounts: { id: string; balanceCents: number | null }[] };
    expect(carried.accounts.find((account) => account.id === verifiedId)?.balanceCents).toBe(300);
  });

  it('reports a ready empty month and bounds unsafe account aggregation', async () => {
    const householdId = randomUUID();
    const memberId = randomUUID();
    await setup.query("INSERT INTO households (id, name) VALUES ($1, 'Ready preview household')", [householdId]);
    await setup.query("INSERT INTO household_members (household_id, user_id, role) VALUES ($1, $2, 'member')", [householdId, memberId]);
    const account = await setup.query<{ id: string }>("INSERT INTO accounts (household_id, name, type, balance_class) VALUES ($1, 'Large asset', 'checking', 'asset') RETURNING id", [householdId]);
    const accountId = account.rows[0]!.id;
    await setup.query("INSERT INTO account_opening_snapshots (household_id, account_id, balance_cents, as_of_date, actor_user_id) VALUES ($1, $2, $3, DATE '2026-07-31', $4)", [householdId, accountId, Number.MAX_SAFE_INTEGER, memberId]);
    const path = `/api/v1/monthly-close/preview?householdId=${householdId}&competence=2026-08`;
    const ready = await (await getMonthlyClosePreview(apiRequest(path, memberId))).json() as { canClose: boolean; blockers: unknown[]; accounts: { balanceCents: number }[] };
    expect(ready.canClose).toBe(true);
    expect(ready.blockers).toEqual([]);
    expect(ready.accounts[0]?.balanceCents).toBe(Number.MAX_SAFE_INTEGER);
    await setup.query(
      `INSERT INTO account_postings (household_id, account_id, source_type, source_id, source_revision, competence, effective_date, amount_cents)
       VALUES ($1, $2, 'account_adjustment', $3, 1, DATE '2026-08-01', DATE '2026-08-31', 1)`,
      [householdId, accountId, randomUUID()],
    );
    expect((await getMonthlyClosePreview(apiRequest(path, memberId))).status).toBe(422);
  });
});

describe('monthly close decision API', () => {
  it('confirms planned, pays pending, cancels unresolved items, and isolates households', async () => {
    const householdId = randomUUID();
    const memberId = randomUUID();
    const otherHouseholdId = randomUUID();
    await setup.query('INSERT INTO households (id, name) VALUES ($1, $2), ($3, $4)',
      [householdId, 'Close action household', otherHouseholdId, 'Other close action household']);
    await setup.query("INSERT INTO household_members (household_id, user_id, role) VALUES ($1, $2, 'member')", [householdId, memberId]);
    const accountId = await createVerifiedAssetAccount(householdId);
    const transaction = async (status: 'planned' | 'pending') => {
      const row = await setup.query<{ id: string }>(
        `INSERT INTO transactions (household_id, type, description, amount_cents, accounting_period,
           due_date, status, responsible_party, account_id)
         VALUES ($1, 'income', 'Close action income', 225, DATE '2026-08-01', DATE '2026-08-20',
           $2, 'shared', $3) RETURNING id`, [householdId, status, accountId],
      );
      return row.rows[0]!.id;
    };
    const plannedId = await transaction('planned');
    const cancelId = await transaction('pending');
    const path = '/api/v1/monthly-close/decisions';
    const call = (transactionId: string, action: string, settledAt?: string, scope = householdId) =>
      decideMonthlyCloseItem(apiRequest(path, memberId, { method: 'POST', body: JSON.stringify({
        householdId: scope, transactionId, competence: '2026-08', action, ...(settledAt ? { settledAt } : {}),
      }) }));
    expect((await call(plannedId, 'pay', '2026-08-20T12:00:00Z')).status).toBe(409);
    expect((await call(plannedId, 'confirm', undefined, otherHouseholdId)).status).toBe(404);
    expect((await call(plannedId, 'confirm')).status).toBe(200);
    const pendingPreview = await getMonthlyClosePreview(apiRequest(
      `/api/v1/monthly-close/preview?householdId=${householdId}&competence=2026-08`, memberId,
    ));
    expect(await pendingPreview.json()).toMatchObject({ canClose: false,
      ordinary: { statuses: { pending: { count: 2 } } } });
    expect(await (await call(plannedId, 'pay', '2026-08-20T12:00:00Z')).json())
      .toMatchObject({ transactionId: plannedId, status: 'paid', carryover: null });
    expect((await call(plannedId, 'cancel')).status).toBe(409);
    expect(await (await call(cancelId, 'cancel')).json())
      .toMatchObject({ transactionId: cancelId, status: 'cancelled', carryover: null });
    const preview = await getMonthlyClosePreview(apiRequest(
      `/api/v1/monthly-close/preview?householdId=${householdId}&competence=2026-08`, memberId,
    ));
    expect(await preview.json()).toMatchObject({ canClose: true,
      ordinary: { totalIncomeCents: 225, statuses: { paid: { count: 1 }, cancelled: { count: 1 } } } });
    expect((await setup.query("SELECT count(*)::integer AS count FROM account_postings WHERE source_type = 'transaction' AND source_id = $1",
      [plannedId])).rows[0]?.count).toBe(1);
  });

  it('derives original certainty from the locked source and carries it exactly once', async () => {
    const householdId = randomUUID();
    const memberId = randomUUID();
    await setup.query("INSERT INTO households (id, name) VALUES ($1, 'Decision household')", [householdId]);
    await setup.query("INSERT INTO household_members (household_id, user_id, role) VALUES ($1, $2, 'member')", [householdId, memberId]);
    const source = await setup.query<{ id: string }>(
      `INSERT INTO transactions (household_id, type, description, amount_cents, accounting_period,
         due_date, status, responsible_party, payment_method, note)
       VALUES ($1, 'expense', 'Carry certainty', 475, DATE '2026-08-01', DATE '2026-08-31',
         'pending', 'shared', 'pix', 'Synthetic note') RETURNING id`, [householdId],
    );
    const transactionId = source.rows[0]!.id;
    const path = '/api/v1/monthly-close/decisions';
    const body = { householdId, transactionId, competence: '2026-08', action: 'carry_over' };
    const request = (payload: unknown, userId = memberId) => apiRequest(path, userId, {
      method: 'POST', body: JSON.stringify(payload), headers: { 'Idempotency-Key': 'carry-certainty' },
    });
    expect((await decideMonthlyCloseItem(request({ ...body, originalStatus: 'planned' }))).status).toBe(400);
    expect((await decideMonthlyCloseItem(apiRequest(path, undefined, { method: 'POST', body: JSON.stringify(body) }))).status).toBe(401);
    const first = await decideMonthlyCloseItem(request(body));
    expect(first.status).toBe(200);
    const result = await first.json() as { status: string; carryover: { id: string; childTransactionId: string; originalStatus: string; destinationCompetence: string } };
    expect(result).toMatchObject({ transactionId, status: 'carried_over', carryover: {
      originalStatus: 'pending', destinationCompetence: '2026-09',
    } });
    expect(await (await decideMonthlyCloseItem(request(body))).json()).toEqual(result);
    expect((await setup.query('SELECT count(*)::integer AS count FROM transaction_carryovers WHERE source_transaction_id = $1', [transactionId])).rows[0]?.count).toBe(1);
    expect((await setup.query(
      `SELECT status, to_char(accounting_period, 'YYYY-MM') AS competence,
         to_char(due_date, 'YYYY-MM-DD') AS due_date, amount_cents, payment_method, note
       FROM transactions WHERE id = $1`,
      [result.carryover.childTransactionId],
    )).rows[0]).toMatchObject({ status: 'pending', competence: '2026-09', due_date: '2026-08-31',
      amount_cents: '475', payment_method: 'pix', note: 'Synthetic note' });
    const carriedHistory = await listTransactions(apiRequest(
      `/api/v1/transactions?householdId=${householdId}&competence=2026-08&status=carried_over`, memberId,
    ));
    expect(await carriedHistory.json()).toMatchObject([{ id: transactionId, status: 'carried_over' }]);
    const audit = await setup.query<{ previous_state: { status: string }; subsequent_state: { status: string } }>(
      `SELECT previous_state, subsequent_state FROM audit_events WHERE entity_type = 'transactions'
       AND entity_id = $1 AND action = 'UPDATE' ORDER BY created_at DESC LIMIT 1`, [transactionId],
    );
    expect(audit.rows[0]).toMatchObject({ previous_state: { status: 'pending' }, subsequent_state: { status: 'carried_over' } });
    const sourcePreview = await getMonthlyClosePreview(apiRequest(
      `/api/v1/monthly-close/preview?householdId=${householdId}&competence=2026-08`, memberId,
    ));
    expect(sourcePreview.status).toBe(200);
    expect(await sourcePreview.json()).toMatchObject({ canClose: true,
      ordinary: { statuses: { planned: { count: 0 }, pending: { count: 0 } } } });
    const destinationPreview = await getMonthlyClosePreview(apiRequest(
      `/api/v1/monthly-close/preview?householdId=${householdId}&competence=2026-09`, memberId,
    ));
    expect(await destinationPreview.json()).toMatchObject({ canClose: false,
      ordinary: { statuses: { pending: { count: 1 } } } });
  });

  it('carries a planned item to the destination forecast without duplicating source totals', async () => {
    const householdId = randomUUID();
    const memberId = randomUUID();
    await setup.query("INSERT INTO households (id, name) VALUES ($1, 'Planned carryover totals household')", [householdId]);
    await setup.query("INSERT INTO household_members (household_id, user_id, role) VALUES ($1, $2, 'member')", [householdId, memberId]);
    const source = await setup.query<{ id: string }>(
      `INSERT INTO transactions (household_id, type, description, amount_cents, accounting_period,
         due_date, status, responsible_party) VALUES ($1, 'expense', 'Planned carryover expense', 475,
         DATE '2026-08-01', DATE '2026-08-31', 'planned', 'shared') RETURNING id`, [householdId],
    );
    const sourceId = source.rows[0]!.id;
    const decision = await decideMonthlyCloseItem(apiRequest('/api/v1/monthly-close/decisions', memberId, {
      method: 'POST', body: JSON.stringify({ householdId, transactionId: sourceId, competence: '2026-08', action: 'carry_over' }),
    }));
    const decisionBody = await decision.clone().text();
    expect(decision.status, `Unexpected carryover response: ${decision.status} ${decisionBody}`).toBe(200);
    const result = await decision.json() as { status: string; carryover: { childTransactionId: string; originalStatus: string; destinationCompetence: string } };
    expect(result).toMatchObject({ status: 'carried_over', carryover: { originalStatus: 'planned', destinationCompetence: '2026-09' } });

    const sourceRow = await setup.query<{ status: string; amount_cents: string }>(
      'SELECT status, amount_cents FROM transactions WHERE id = $1', [sourceId],
    );
    const childRow = await setup.query<{ status: string; amount_cents: string; due_date: string }>(
      `SELECT status, amount_cents, to_char(due_date, 'YYYY-MM-DD') AS due_date
       FROM transactions WHERE id = $1`, [result.carryover.childTransactionId],
    );
    expect(sourceRow.rows[0]).toEqual({ status: 'carried_over', amount_cents: '475' });
    expect(childRow.rows[0]).toEqual({ status: 'planned', amount_cents: '475', due_date: '2026-08-31' });

    const preview = async (competence: string) => getMonthlyClosePreview(apiRequest(
      `/api/v1/monthly-close/preview?householdId=${householdId}&competence=${competence}`, memberId,
    ));
    const sourcePreview = await (await preview('2026-08')).json() as {
      ordinary: { totalExpenseCents: number; statuses: { planned: { count: number; items: readonly { id: string }[] } } };
    };
    expect(sourcePreview.ordinary).toMatchObject({ totalExpenseCents: 0, statuses: { planned: { count: 0, items: [] } } });
    const destinationPreview = await (await preview('2026-09')).json() as {
      ordinary: { totalExpenseCents: number; statuses: { planned: { count: number; items: readonly { id: string }[] } } };
    };
    expect(destinationPreview.ordinary).toMatchObject({ totalExpenseCents: 0,
      statuses: { planned: { count: 1, items: [{ id: result.carryover.childTransactionId }] } } });

    const sourceDashboard = await (await getMonthlyDashboard(apiRequest(
      `/api/v1/dashboard/monthly?householdId=${householdId}&competence=2026-08`, memberId,
    ))).json() as { totalExpenseCents: number; forecast: { planned: { totalExpenseCents: number }; projected: { totalExpenseCents: number } } };
    expect(sourceDashboard).toMatchObject({ totalExpenseCents: 0,
      forecast: { planned: { totalExpenseCents: 0 }, projected: { totalExpenseCents: 0 } } });
    const destinationDashboard = await (await getMonthlyDashboard(apiRequest(
      `/api/v1/dashboard/monthly?householdId=${householdId}&competence=2026-09`, memberId,
    ))).json() as { totalExpenseCents: number; forecast: { planned: { totalExpenseCents: number }; projected: { totalExpenseCents: number } } };
    expect(destinationDashboard).toMatchObject({ totalExpenseCents: 0,
      forecast: { planned: { totalExpenseCents: 475 }, projected: { totalExpenseCents: 475 } } });
  });

  it('rolls back source and child when the carryover link cannot be inserted', async () => {
    const householdId = randomUUID();
    const memberId = randomUUID();
    await setup.query("INSERT INTO households (id, name) VALUES ($1, 'Rollback household')", [householdId]);
    await setup.query("INSERT INTO household_members (household_id, user_id, role) VALUES ($1, $2, 'member')", [householdId, memberId]);
    const source = await setup.query<{ id: string }>(
      `INSERT INTO transactions (household_id, type, description, amount_cents, accounting_period,
         due_date, status, responsible_party) VALUES ($1, 'income', 'Rollback source', 321,
         DATE '2026-08-01', DATE '2026-08-17', 'planned', 'shared') RETURNING id`, [householdId],
    );
    await setup.query(`CREATE FUNCTION reject_carryover_test() RETURNS trigger LANGUAGE plpgsql AS $$
      BEGIN IF NEW.household_id = '${householdId}'::uuid THEN RAISE EXCEPTION 'Synthetic link failure'; END IF;
      RETURN NEW; END $$`);
    await setup.query(`CREATE TRIGGER reject_carryover_test BEFORE INSERT ON transaction_carryovers
      FOR EACH ROW EXECUTE FUNCTION reject_carryover_test()`);
    try {
      const response = await decideMonthlyCloseItem(apiRequest('/api/v1/monthly-close/decisions', memberId, {
        method: 'POST', body: JSON.stringify({ householdId, transactionId: source.rows[0]!.id,
          competence: '2026-08', action: 'carry_over' }),
      }));
      expect(response.status).toBe(500);
      expect((await setup.query('SELECT status FROM transactions WHERE id = $1', [source.rows[0]!.id])).rows[0]?.status).toBe('planned');
      expect((await setup.query('SELECT count(*)::integer AS count FROM transactions WHERE household_id = $1', [householdId])).rows[0]?.count).toBe(1);
    } finally {
      await setup.query('DROP TRIGGER reject_carryover_test ON transaction_carryovers');
      await setup.query('DROP FUNCTION reject_carryover_test()');
    }
  });

  it('preserves recurrence and installment origin identities on carried children', async () => {
    const householdId = randomUUID();
    const memberId = randomUUID();
    await setup.query("INSERT INTO households (id, name) VALUES ($1, 'Series decision household')", [householdId]);
    await setup.query("INSERT INTO household_members (household_id, user_id, role) VALUES ($1, $2, 'member')", [householdId, memberId]);
    const source = async (description: string) => (await setup.query<{ id: string }>(
      `INSERT INTO transactions (household_id, type, description, amount_cents, accounting_period,
         due_date, status, responsible_party) VALUES ($1, 'expense', $2, 500,
         DATE '2026-08-01', DATE '2026-08-17', 'planned', 'shared') RETURNING id`,
      [householdId, description],
    )).rows[0]!.id;
    const recurringId = await source('Recurring carryover');
    const installmentId = await source('Installment carryover');
    const rule = await setup.query<{ id: string }>(`INSERT INTO recurrence_rules
      (household_id, description, transaction_type, amount_cents, responsible_party,
       interval_unit, interval_count, start_date)
      VALUES ($1, 'Recurring carryover', 'expense', 500, 'shared', 'month', 1,
       DATE '2026-08-17') RETURNING id`, [householdId]);
    const recurrence = await setup.query<{ id: string }>(`INSERT INTO recurrence_occurrences
      (household_id, rule_id, occurrence_date, transaction_id)
      VALUES ($1, $2, DATE '2026-08-17', $3) RETURNING id`,
    [householdId, rule.rows[0]!.id, recurringId]);
    const plan = await setup.query<{ id: string }>(`INSERT INTO installment_plans
      (household_id, description, total_amount_cents, installment_count, purchase_date,
       first_due_date, responsible_party)
      VALUES ($1, 'Installment carryover', 1000, 2, DATE '2026-08-01', DATE '2026-08-17',
       'shared') RETURNING id`, [householdId]);
    const installment = await setup.query<{ id: string }>(`INSERT INTO installment_occurrences
      (household_id, plan_id, installment_number, transaction_id)
      VALUES ($1, $2, 1, $3) RETURNING id`, [householdId, plan.rows[0]!.id, installmentId]);
    for (const transactionId of [recurringId, installmentId]) {
      const response = await decideMonthlyCloseItem(apiRequest('/api/v1/monthly-close/decisions', memberId, {
        method: 'POST', body: JSON.stringify({ householdId, transactionId, competence: '2026-08', action: 'carry_over' }),
      }));
      expect(response.status).toBe(200);
      const result = await response.json() as { carryover: { childTransactionId: string } };
      expect((await setup.query('SELECT count(*)::integer AS count FROM recurrence_occurrences WHERE transaction_id = $1',
        [result.carryover.childTransactionId])).rows[0]?.count).toBe(0);
      expect((await setup.query('SELECT count(*)::integer AS count FROM installment_occurrences WHERE transaction_id = $1',
        [result.carryover.childTransactionId])).rows[0]?.count).toBe(0);
    }
    const links = await setup.query<{ recurrence_occurrence_id: string | null; installment_occurrence_id: string | null }>(
      `SELECT recurrence_occurrence_id, installment_occurrence_id FROM transaction_carryovers
       WHERE household_id = $1 ORDER BY source_transaction_id`, [householdId],
    );
    expect(links.rows).toEqual(expect.arrayContaining([
      { recurrence_occurrence_id: recurrence.rows[0]!.id, installment_occurrence_id: null },
      { recurrence_occurrence_id: null, installment_occurrence_id: installment.rows[0]!.id },
    ]));
    expect((await setup.query('SELECT public.create_recurrence_occurrence($1, DATE \'2026-08-17\') AS transaction_id',
      [rule.rows[0]!.id])).rows[0]?.transaction_id).toBeNull();
    expect((await setup.query('SELECT installment_number FROM installment_occurrences WHERE plan_id = $1',
      [plan.rows[0]!.id])).rows).toEqual([{ installment_number: 1 }]);
  });
});

describe('monthly close revision API', () => {
  it('persists an immutable snapshot, requires an active administrator to reopen, and appends revisions', async () => {
    const householdId = randomUUID();
    const memberId = randomUUID();
    const administratorId = randomUUID();
    const revokedAdministratorId = randomUUID();
    const outsiderId = randomUUID();
    await setup.query('INSERT INTO households (id, name) VALUES ($1, $2), ($3, $4)',
      [householdId, 'Close revision household', outsiderId, 'Other close revision household']);
    await setup.query("INSERT INTO household_members (household_id, user_id, role) VALUES ($1, $2, 'member'), ($1, $3, 'administrator'), ($1, $4, 'administrator'), ($5, $6, 'administrator')",
      [householdId, memberId, administratorId, revokedAdministratorId, outsiderId, randomUUID()]);
    await setup.query("UPDATE household_members SET status = 'revoked' WHERE household_id = $1 AND user_id = $2",
      [householdId, revokedAdministratorId]);
    const account = await setup.query<{ id: string }>(
      "INSERT INTO accounts (household_id, name, type, balance_class) VALUES ($1, 'Snapshot asset', 'checking', 'asset') RETURNING id",
      [householdId],
    );
    const accountId = account.rows[0]!.id;
    await setup.query(
      `INSERT INTO account_opening_snapshots (household_id, account_id, balance_cents, as_of_date, actor_user_id)
       VALUES ($1, $2, 1234, DATE '2020-01-01', $3)`, [householdId, accountId, memberId],
    );
    const closePath = '/api/v1/monthly-close/close';
    const closeBody = { householdId, competence: '2026-08' };
    const close = (actorId = memberId) => closeMonthlyPeriod(apiRequest(closePath, actorId, {
      method: 'POST', body: JSON.stringify(closeBody),
    }));

    expect((await close()).status).toBe(201);
    const revision = await (await listMonthlyCloseRevisions(apiRequest(
      `/api/v1/monthly-close/revisions?householdId=${householdId}&competence=2026-08`, memberId,
    ))).json() as readonly { revision: number; snapshot: { accounts: readonly { id: string; balanceCents: number }[]; ordinary: unknown; stocks: unknown; food: unknown }; reopenedAt: string | null }[];
    expect(revision).toHaveLength(1);
    expect(revision[0]).toMatchObject({ revision: 1, reopenedAt: null, snapshot: {
      householdId, competence: '2026-08', canClose: true, ordinary: { totalIncomeCents: 0, totalExpenseCents: 0, resultCents: 0 },
      accounts: [{ id: accountId, balanceCents: 1234 }], stocks: { vaultBalanceCents: 0, loanOutstandingPrincipalCents: 0 },
      food: { paidConsumptionCents: 0, rollsOver: false },
    } });

    const reopenPath = '/api/v1/monthly-close/reopen';
    const reopen = (actorId: string, reason: string) => reopenMonthlyPeriod(apiRequest(reopenPath, actorId, {
      method: 'POST', body: JSON.stringify({ ...closeBody, reason }),
    }));
    expect((await reopen(memberId, 'Member cannot reopen')).status).toBe(403);
    expect((await reopen(revokedAdministratorId, 'Revoked administrator cannot reopen')).status).toBe(404);
    expect((await reopen(administratorId, '   ')).status).toBe(400);
    const reopened = await reopen(administratorId, 'Correct a historical transaction');
    expect(reopened.status).toBe(200);
    expect(await reopened.json()).toMatchObject({ revision: 1, reason: 'Correct a historical transaction', actorUserId: administratorId });
    expect((await reopen(administratorId, 'Already reopened')).status).toBe(409);

    const secondClose = await close();
    expect(secondClose.status).toBe(201);
    expect(await secondClose.json()).toMatchObject({ revision: 2 });
    const historyResponse = await listMonthlyCloseRevisions(apiRequest(
      `/api/v1/monthly-close/revisions?householdId=${householdId}&competence=2026-08`, memberId,
    ));
    expect(historyResponse.status).toBe(200);
    const history = await historyResponse.json() as readonly { revision: number; reopenedAt: string | null; snapshot: unknown }[];
    expect(history.map(({ revision: number }) => number)).toEqual([2, 1]);
    expect(history[0]?.reopenedAt).toBeNull();
    expect(history[1]?.reopenedAt).toBeTruthy();
    expect(history[1]?.snapshot).toEqual(revision[0]?.snapshot);
    expect((await listMonthlyCloseRevisions(apiRequest(
      `/api/v1/monthly-close/revisions?householdId=${householdId}&competence=2026-08`, outsiderId,
    ))).status).toBe(404);

    const audit = await setup.query<{ actor_user_id: string; action: string; entity_type: string }>(
      `SELECT actor_user_id, action, entity_type FROM audit_events WHERE household_id = $1
       AND entity_type IN ('monthly_close_revisions', 'monthly_close_reopen_events') ORDER BY created_at`, [householdId],
    );
    expect(audit.rows).toEqual([
      { actor_user_id: memberId, action: 'INSERT', entity_type: 'monthly_close_revisions' },
      { actor_user_id: administratorId, action: 'INSERT', entity_type: 'monthly_close_reopen_events' },
      { actor_user_id: memberId, action: 'INSERT', entity_type: 'monthly_close_revisions' },
    ]);
  });

  it('refuses unresolved close blockers and serializes concurrent close attempts', async () => {
    const householdId = randomUUID();
    const memberId = randomUUID();
    const administratorId = randomUUID();
    await setup.query("INSERT INTO households (id, name) VALUES ($1, 'Concurrent close household')", [householdId]);
    await setup.query("INSERT INTO household_members (household_id, user_id, role) VALUES ($1, $2, 'member'), ($1, $3, 'administrator')",
      [householdId, memberId, administratorId]);
    const accountId = await createVerifiedAssetAccount(householdId);
    const pending = await setup.query<{ id: string }>(
      `INSERT INTO transactions (household_id, type, description, amount_cents, accounting_period, status, responsible_party, account_id)
       VALUES ($1, 'expense', 'Blocking pending item', 100, DATE '2026-08-01', 'pending', 'shared', $2) RETURNING id`,
      [householdId, accountId],
    );
    const close = () => closeMonthlyPeriod(apiRequest('/api/v1/monthly-close/close', memberId, {
      method: 'POST', body: JSON.stringify({ householdId, competence: '2026-08' }),
    }));
    expect((await close()).status).toBe(409);
    expect((await setup.query('SELECT id FROM monthly_close_revisions WHERE household_id = $1', [householdId])).rows).toHaveLength(0);
    await setup.query("UPDATE transactions SET status = 'cancelled' WHERE id = $1", [pending.rows[0]!.id]);
    const competenceLock = `monthly-close-household:${householdId}`;
    await setup.query('SELECT pg_advisory_lock(hashtextextended($1, 0))', [competenceLock]);
    try {
      const attempts = [close(), close()];
      const deadline = Date.now() + 5_000;
      let waiters = 0;
      while (Date.now() < deadline) {
        const result = await setup.query<{ readonly count: string }>(
          `SELECT count(*)::text AS count FROM pg_locks
           WHERE locktype = 'advisory' AND NOT granted AND pid <> pg_backend_pid()
             AND classid = ((hashtextextended($1, 0) >> 32) & 4294967295)::oid
             AND objid = (hashtextextended($1, 0) & 4294967295)::oid AND objsubid = 1`, [competenceLock],
        );
        waiters = Number(result.rows[0]?.count ?? '0');
        if (waiters >= 2) break;
        await new Promise((resolve) => setTimeout(resolve, 10));
      }
      expect(waiters).toBeGreaterThanOrEqual(2);
      await setup.query('SELECT pg_advisory_unlock(hashtextextended($1, 0))', [competenceLock]);
      expect((await Promise.all(attempts)).map(({ status }) => status).sort()).toEqual([201, 409]);
    } finally {
      await setup.query('SELECT pg_advisory_unlock(hashtextextended($1, 0))', [competenceLock]);
    }
    expect((await setup.query('SELECT revision FROM monthly_close_revisions WHERE household_id = $1', [householdId])).rows).toEqual([{ revision: 1 }]);
    const reopen = (reason: string) => reopenMonthlyPeriod(apiRequest('/api/v1/monthly-close/reopen', administratorId, {
      method: 'POST', body: JSON.stringify({ householdId, competence: '2026-08', reason }),
    }));
    await setup.query('SELECT pg_advisory_lock(hashtextextended($1, 0))', [competenceLock]);
    try {
      const reopenAttempts = [reopen('First concurrent reopen'), reopen('Second concurrent reopen')];
      const deadline = Date.now() + 5_000;
      let waiters = 0;
      while (Date.now() < deadline) {
        const result = await setup.query<{ readonly count: string }>(
          `SELECT count(*)::text AS count FROM pg_locks
           WHERE locktype = 'advisory' AND NOT granted AND pid <> pg_backend_pid()
             AND classid = ((hashtextextended($1, 0) >> 32) & 4294967295)::oid
             AND objid = (hashtextextended($1, 0) & 4294967295)::oid AND objsubid = 1`, [competenceLock],
        );
        waiters = Number(result.rows[0]?.count ?? '0');
        if (waiters >= 2) break;
        await new Promise((resolve) => setTimeout(resolve, 10));
      }
      expect(waiters).toBeGreaterThanOrEqual(2);
      await setup.query('SELECT pg_advisory_unlock(hashtextextended($1, 0))', [competenceLock]);
      expect((await Promise.all(reopenAttempts)).map(({ status }) => status).sort()).toEqual([200, 409]);
    } finally {
      await setup.query('SELECT pg_advisory_unlock(hashtextextended($1, 0))', [competenceLock]);
    }
    expect((await setup.query('SELECT id FROM monthly_close_reopen_events WHERE household_id = $1', [householdId])).rows).toHaveLength(1);
  });

  it('rechecks active administrator membership after waiting for the competence lock', async () => {
    const householdId = randomUUID();
    const memberId = randomUUID();
    const administratorId = randomUUID();
    const competence = '2026-08';
    const lockKey = `monthly-close:${householdId}:${competence}`;
    await setup.query("INSERT INTO households (id, name) VALUES ($1, 'Revoked administrator close household')", [householdId]);
    await setup.query("INSERT INTO household_members (household_id, user_id, role) VALUES ($1, $2, 'member'), ($1, $3, 'administrator')",
      [householdId, memberId, administratorId]);
    await createVerifiedAssetAccount(householdId);
    expect((await closeMonthlyPeriod(apiRequest('/api/v1/monthly-close/close', memberId, {
      method: 'POST', body: JSON.stringify({ householdId, competence }),
    }))).status).toBe(201);

    await setup.query('SELECT pg_advisory_lock(hashtextextended($1, 0))', [lockKey]);
    try {
      const reopening = reopenMonthlyPeriod(apiRequest('/api/v1/monthly-close/reopen', administratorId, {
        method: 'POST', body: JSON.stringify({ householdId, competence, reason: 'Synthetic concurrent revocation' }),
      }));
      const deadline = Date.now() + 5_000;
      let waiting = false;
      while (Date.now() < deadline) {
        const result = await setup.query<{ readonly count: string }>(
          `SELECT count(*)::text AS count FROM pg_locks
           WHERE locktype = 'advisory' AND NOT granted AND pid <> pg_backend_pid()
             AND classid = ((hashtextextended($1, 0) >> 32) & 4294967295)::oid
             AND objid = (hashtextextended($1, 0) & 4294967295)::oid AND objsubid = 1`, [lockKey],
        );
        if (Number(result.rows[0]?.count ?? '0') > 0) { waiting = true; break; }
        await new Promise((resolve) => setTimeout(resolve, 10));
      }
      expect(waiting).toBe(true);
      await setup.query("UPDATE household_members SET status = 'revoked' WHERE household_id = $1 AND user_id = $2",
        [householdId, administratorId]);
      await setup.query('SELECT pg_advisory_unlock(hashtextextended($1, 0))', [lockKey]);
      expect((await reopening).status).toBe(404);
      expect((await setup.query('SELECT id FROM monthly_close_reopen_events WHERE household_id = $1', [householdId])).rows).toHaveLength(0);
    } finally {
      await setup.query('SELECT pg_advisory_unlock(hashtextextended($1, 0))', [lockKey]);
    }
  });
});

describe('closed competence mutation guards', () => {
  it('blocks recurrence occurrence edits when either its source or destination competence is closed', async () => {
    const householdId = randomUUID();
    const memberId = randomUUID();
    await setup.query("INSERT INTO households (id, name) VALUES ($1, 'Closed recurrence occurrence household')", [householdId]);
    await setup.query("INSERT INTO household_members (household_id, user_id, role) VALUES ($1, $2, 'member')",
      [householdId, memberId]);
    const close = await closeMonthlyPeriod(apiRequest('/api/v1/monthly-close/close', memberId, {
      method: 'POST', body: JSON.stringify({ householdId, competence: '2026-08' }),
    }));
    expect(close.status).toBe(201);

    const dueDateResult = await setup.query<{ readonly due_date: Date }>('SELECT current_date + 10 AS due_date');
    const dueDate = dueDateResult.rows[0]?.due_date.toISOString().slice(0, 10);
    if (dueDate === undefined) throw new Error('Expected a future occurrence date');
    const rule = await setup.query<{ readonly id: string }>(
      `INSERT INTO recurrence_rules
        (household_id, description, transaction_type, amount_cents, responsible_party,
         interval_unit, interval_count, start_date)
       VALUES ($1, 'Sample future expense', 'expense', 500, 'shared', 'week', 1, $2::date)
       RETURNING id`, [householdId, dueDate],
    );
    const transaction = await setup.query<{ readonly id: string }>(
      `INSERT INTO transactions (household_id, type, description, amount_cents, accounting_period,
         due_date, status, responsible_party)
       VALUES ($1, 'expense', 'Sample future expense', 500, DATE '2026-08-01', $2::date, 'planned', 'shared')
       RETURNING id`, [householdId, dueDate],
    );
    const occurrence = await setup.query<{ readonly id: string }>(
      `INSERT INTO recurrence_occurrences (household_id, rule_id, occurrence_date, transaction_id)
       VALUES ($1, $2, $3::date, $4) RETURNING id`,
      [householdId, rule.rows[0]?.id, dueDate, transaction.rows[0]?.id],
    );
    const response = await updateRecurrence(apiRequest(
      `/api/v1/recurrences/${rule.rows[0]?.id}?householdId=${householdId}`, memberId, {
        method: 'PATCH', headers: { 'idempotency-key': 'closed-recurrence-occurrence-edit' },
        body: JSON.stringify({ editScope: 'occurrence', occurrenceId: occurrence.rows[0]?.id, accountingPeriod: '2026-09' }),
      }), { params: Promise.resolve({ id: rule.rows[0]?.id ?? '' }) });

    expect(response.status).toBe(409);
    expect(await response.json()).toMatchObject({ code: 'competence_closed' });
    expect((await setup.query<{ readonly accounting_period: Date; readonly individually_edited_at: Date | null }>(
      `SELECT transaction_row.accounting_period, occurrence.individually_edited_at
       FROM transactions transaction_row JOIN recurrence_occurrences occurrence
         ON occurrence.household_id = transaction_row.household_id AND occurrence.transaction_id = transaction_row.id
       WHERE transaction_row.id = $1`, [transaction.rows[0]?.id],
    )).rows[0]).toMatchObject({ accounting_period: new Date('2026-08-01T00:00:00.000Z'), individually_edited_at: null });

    const seriesEdit = await updateRecurrence(apiRequest(
      `/api/v1/recurrences/${rule.rows[0]?.id}?householdId=${householdId}`, memberId, {
        method: 'PATCH', headers: { 'idempotency-key': 'closed-recurrence-series-edit' },
        body: JSON.stringify({ editScope: 'series', amountCents: 600 }),
      }), { params: Promise.resolve({ id: rule.rows[0]?.id ?? '' }) });
    expect(seriesEdit.status).toBe(409);
    expect(await seriesEdit.json()).toMatchObject({ code: 'competence_closed' });

    const closedRuleCreate = await createRecurrence(apiRequest('/api/v1/recurrences', memberId, {
      method: 'POST', headers: { 'idempotency-key': 'closed-recurrence-rule-create' },
      body: JSON.stringify({ householdId, description: 'Sample closed recurrence', transactionType: 'expense',
        amountCents: 100, responsibleParty: 'shared', intervalUnit: 'month', intervalCount: 1,
        startDate: '2026-08-01', endDate: '2026-08-31' }),
    }));
    expect(closedRuleCreate.status).toBe(409);
  });

  it('requires explicit confirmation when editing a recurrence due on the Brazil-local current date', async () => {
    const householdId = randomUUID();
    const memberId = randomUUID();
    const dueDate = brazilToday();
    await setup.query("INSERT INTO households (id, name) VALUES ($1, 'Same-day recurrence household')", [householdId]);
    await setup.query("INSERT INTO household_members (household_id, user_id, role) VALUES ($1, $2, 'member')",
      [householdId, memberId]);
    const rule = await setup.query<{ readonly id: string }>(
      `INSERT INTO recurrence_rules (household_id, description, transaction_type, amount_cents,
         responsible_party, interval_unit, interval_count, start_date)
       VALUES ($1, 'Sample same-day expense', 'expense', 500, 'shared', 'day', 1, $2::date) RETURNING id`,
      [householdId, dueDate],
    );
    const transaction = await setup.query<{ readonly id: string }>(
      `INSERT INTO transactions (household_id, type, description, amount_cents, accounting_period,
         due_date, status, responsible_party)
       VALUES ($1, 'expense', 'Sample same-day expense', 500, date_trunc('month', $2::date), $2::date, 'pending', 'shared')
       RETURNING id`, [householdId, dueDate],
    );
    const occurrence = await setup.query<{ readonly id: string }>(
      `INSERT INTO recurrence_occurrences (household_id, rule_id, occurrence_date, transaction_id)
       VALUES ($1, $2, $3::date, $4) RETURNING id`,
      [householdId, rule.rows[0]?.id, dueDate, transaction.rows[0]?.id],
    );
    const update = (confirmOccurrenceOnEditDate: boolean, key: string) => updateRecurrence(apiRequest(
      `/api/v1/recurrences/${rule.rows[0]?.id}?householdId=${householdId}`, memberId, {
        method: 'PATCH', headers: { 'idempotency-key': key },
        body: JSON.stringify({ editScope: 'occurrence', occurrenceId: occurrence.rows[0]?.id,
          amountCents: 600, confirmOccurrenceOnEditDate }),
      }), { params: Promise.resolve({ id: rule.rows[0]?.id ?? '' }) });

    const rejected = await update(false, 'same-day-occurrence-unconfirmed');
    expect(rejected.status).toBe(409);
    const accepted = await update(true, 'same-day-occurrence-confirmed');
    expect(accepted.status).toBe(200);
    expect((await setup.query<{ readonly amount_cents: string }>(
      'SELECT amount_cents FROM transactions WHERE id = $1', [transaction.rows[0]?.id],
    )).rows[0]?.amount_cents).toBe('600');
  });

  it('applies a confirmed same-day occurrence when editing the recurrence series', async () => {
    const householdId = randomUUID();
    const memberId = randomUUID();
    const dueDate = brazilToday();
    await setup.query("INSERT INTO households (id, name) VALUES ($1, 'Same-day series household')", [householdId]);
    await setup.query("INSERT INTO household_members (household_id, user_id, role) VALUES ($1, $2, 'member')",
      [householdId, memberId]);
    const rule = await setup.query<{ readonly id: string }>(
      `INSERT INTO recurrence_rules (household_id, description, transaction_type, amount_cents,
         responsible_party, interval_unit, interval_count, start_date)
       VALUES ($1, 'Sample same-day series expense', 'expense', 500, 'shared', 'day', 1, $2::date) RETURNING id`,
      [householdId, dueDate],
    );
    const transaction = await setup.query<{ readonly id: string }>(
      `INSERT INTO transactions (household_id, type, description, amount_cents, accounting_period,
         due_date, status, responsible_party)
       VALUES ($1, 'expense', 'Sample same-day series expense', 500, date_trunc('month', $2::date), $2::date, 'pending', 'shared')
       RETURNING id`, [householdId, dueDate],
    );
    await setup.query(
      `INSERT INTO recurrence_occurrences (household_id, rule_id, occurrence_date, transaction_id)
       VALUES ($1, $2, $3::date, $4)`, [householdId, rule.rows[0]?.id, dueDate, transaction.rows[0]?.id],
    );
    const update = (confirmOccurrenceOnEditDate: boolean, key: string) => updateRecurrence(apiRequest(
      `/api/v1/recurrences/${rule.rows[0]?.id}?householdId=${householdId}`, memberId, {
        method: 'PATCH', headers: { 'idempotency-key': key },
        body: JSON.stringify({ editScope: 'series', description: 'Updated same-day series expense', amountCents: 600,
          confirmOccurrenceOnEditDate }),
      }), { params: Promise.resolve({ id: rule.rows[0]?.id ?? '' }) });

    expect((await update(false, 'same-day-series-unconfirmed')).status).toBe(409);
    expect((await update(true, 'same-day-series-confirmed')).status).toBe(200);
    expect((await setup.query<{ readonly amount_cents: string; readonly description: string }>(
      'SELECT amount_cents, description FROM transactions WHERE id = $1', [transaction.rows[0]?.id],
    )).rows[0]).toEqual({ amount_cents: '600', description: 'Updated same-day series expense' });
  });

  it('guards installment creation, rebalance, reschedule, and cancellation by each affected competence', async () => {
    const householdId = randomUUID();
    const memberId = randomUUID();
    await setup.query("INSERT INTO households (id, name) VALUES ($1, 'Closed installment household')", [householdId]);
    await setup.query("INSERT INTO household_members (household_id, user_id, role) VALUES ($1, $2, 'member')",
      [householdId, memberId]);
    const closed = await closeMonthlyPeriod(apiRequest('/api/v1/monthly-close/close', memberId, {
      method: 'POST', body: JSON.stringify({ householdId, competence: '2026-08' }),
    }));
    expect(closed.status).toBe(201);

    const closedPlan = await createInstallmentPlan(apiRequest('/api/v1/installment-plans', memberId, {
      method: 'POST', headers: { 'idempotency-key': 'closed-installment-create' },
      body: JSON.stringify({ householdId, description: 'Sample future purchase', totalAmountCents: 1000,
        installmentCount: 2, purchaseDate: '2026-07-01', firstDueDate: '2026-08-15', responsibleParty: 'shared', initialStatus: 'planned' }),
    }));
    expect(closedPlan.status).toBe(409);

    const future = await setup.query<{ readonly due_date: Date }>('SELECT current_date + 10 AS due_date');
    const dueDate = future.rows[0]?.due_date.toISOString().slice(0, 10);
    if (dueDate === undefined) throw new Error('Expected an upcoming installment date');
    const created = await createInstallmentPlan(apiRequest('/api/v1/installment-plans', memberId, {
      method: 'POST', headers: { 'idempotency-key': 'open-installment-create' },
      body: JSON.stringify({ householdId, description: 'Sample future purchase', totalAmountCents: 1000,
        installmentCount: 2, purchaseDate: dueDate, firstDueDate: dueDate, responsibleParty: 'shared', initialStatus: 'planned' }),
    }));
    expect(created.status).toBe(201);
    const plan = await created.json() as { readonly id: string; readonly installments: readonly { readonly id: string; readonly transactionId: string }[] };
    const first = plan.installments[0];
    if (first === undefined) throw new Error('Expected the first generated installment');
    await setup.query("UPDATE transactions SET accounting_period = DATE '2026-08-01' WHERE id = $1", [first.transactionId]);

    const rebalance = await updateInstallmentPlan(apiRequest(
      `/api/v1/installment-plans/${plan.id}?householdId=${householdId}`, memberId, {
        method: 'PATCH', headers: { 'idempotency-key': 'closed-installment-rebalance' },
        body: JSON.stringify({ totalAmountCents: 1200 }),
      }), { params: Promise.resolve({ id: plan.id }) });
    expect(rebalance.status).toBe(409);
    expect(await rebalance.json()).toMatchObject({ code: 'competence_closed' });

    const reschedule = await updateInstallmentOccurrence(apiRequest(
      `/api/v1/installment-plans/${plan.id}/installments/${first.id}?householdId=${householdId}`, memberId, {
        method: 'PATCH', headers: { 'idempotency-key': 'closed-installment-reschedule' },
        body: JSON.stringify({ dueDate, competence: '2026-09', editScope: 'occurrence' }),
      }), { params: Promise.resolve({ id: plan.id, occurrenceId: first.id }) });
    const rescheduleBody = await reschedule.json();
    expect(reschedule.status, JSON.stringify(rescheduleBody)).toBe(409);
    expect(rescheduleBody).toMatchObject({ code: 'competence_closed' });

    const cancel = await cancelInstallmentPlan(apiRequest(
      `/api/v1/installment-plans/${plan.id}/cancel?householdId=${householdId}`, memberId, {
        method: 'POST', headers: { 'idempotency-key': 'closed-installment-cancel' },
      }), { params: Promise.resolve({ id: plan.id }) });
    expect(cancel.status).toBe(409);
    expect(await cancel.json()).toMatchObject({ code: 'competence_closed' });
    expect((await setup.query<{ readonly status: string; readonly amount_cents: string; readonly accounting_period: Date }>(
      `SELECT plan.status, transaction_row.amount_cents, transaction_row.accounting_period
       FROM installment_plans plan JOIN installment_occurrences occurrence
         ON occurrence.household_id = plan.household_id AND occurrence.plan_id = plan.id
       JOIN transactions transaction_row ON transaction_row.household_id = occurrence.household_id
         AND transaction_row.id = occurrence.transaction_id
       WHERE plan.id = $1 AND occurrence.id = $2`, [plan.id, first.id],
    )).rows[0]).toMatchObject({ status: 'active', amount_cents: '500', accounting_period: new Date('2026-08-01T00:00:00.000Z') });
  });

  it('blocks every ordinary transaction write in a closed competence but preserves other open periods', async () => {
    const householdId = randomUUID();
    const memberId = randomUUID();
    const administratorId = randomUUID();
    await setup.query("INSERT INTO households (id, name) VALUES ($1, 'Closed mutation guard household')", [householdId]);
    await setup.query("INSERT INTO household_members (household_id, user_id, role) VALUES ($1, $2, 'member'), ($1, $3, 'administrator')",
      [householdId, memberId, administratorId]);
    const accountId = await createVerifiedAssetAccount(householdId);
    const competence = '2026-08';
    const close = await closeMonthlyPeriod(apiRequest('/api/v1/monthly-close/close', memberId, {
      method: 'POST', body: JSON.stringify({ householdId, competence }),
    }));
    expect(close.status).toBe(201);

    const sourceRows = await setup.query<{ readonly id: string; readonly status: string }>(
      `INSERT INTO transactions (household_id, type, description, amount_cents, accounting_period,
         settled_at, status, responsible_party, account_id)
       VALUES ($1, 'expense', 'Closed paid fixture', 200, DATE '2026-08-01', TIMESTAMPTZ '2026-08-15T12:00:00Z', 'paid', 'shared', $2),
              ($1, 'expense', 'Closed pending fixture', 300, DATE '2026-08-01', NULL, 'pending', 'shared', $2),
              ($1, 'expense', 'Closed planned fixture', 400, DATE '2026-08-01', NULL, 'planned', 'shared', $2)
       RETURNING id, status`, [householdId, accountId],
    );
    const paidId = sourceRows.rows.find(({ status }) => status === 'paid')!.id;
    const pendingId = sourceRows.rows.find(({ status }) => status === 'pending')!.id;
    const plannedId = sourceRows.rows.find(({ status }) => status === 'planned')!.id;
    const settlement = `${brazilToday()}T12:00:00.000Z`;
    const closedRequests: readonly [string, Promise<Response>][] = [
      ['create', createTransaction(apiRequest('/api/v1/transactions', memberId, { method: 'POST', body: JSON.stringify({
        householdId, description: 'Closed create attempt', type: 'expense', amountCents: 100, competence,
        responsibleParty: 'shared', status: 'pending', accountId,
      }) }))],
      ['edit', updateTransaction(apiRequest(`/api/v1/transactions/${paidId}?householdId=${householdId}`, memberId, {
        method: 'PATCH', body: JSON.stringify({ note: 'Closed edit attempt' }),
      }), { params: Promise.resolve({ id: paidId }) })],
      ['move out of closed competence', updateTransaction(apiRequest(`/api/v1/transactions/${paidId}?householdId=${householdId}`, memberId, {
        method: 'PATCH', body: JSON.stringify({ competence: '2026-07' }),
      }), { params: Promise.resolve({ id: paidId }) })],
      ['delete', deleteTransaction(apiRequest(`/api/v1/transactions/${paidId}?householdId=${householdId}`, memberId, { method: 'DELETE' }),
        { params: Promise.resolve({ id: paidId }) })],
      ['settle', settleTransaction(apiRequest(`/api/v1/transactions/${pendingId}/settle?householdId=${householdId}`, memberId, {
        method: 'POST', body: JSON.stringify({ settledAt: settlement }),
      }), { params: Promise.resolve({ id: pendingId }) })],
      ['cancel', cancelTransaction(apiRequest(`/api/v1/transactions/${paidId}/cancel?householdId=${householdId}`, memberId, { method: 'POST' }),
        { params: Promise.resolve({ id: paidId }) })],
      ['confirm', confirmTransaction(apiRequest(`/api/v1/transactions/${plannedId}/confirm?householdId=${householdId}`, memberId, { method: 'POST' }),
        { params: Promise.resolve({ id: plannedId }) })],
    ];
    for (const [operation, response] of closedRequests) {
      const result = await response;
      expect(result.status, `${operation} must be rejected`).toBe(409);
      expect(result.headers.get('content-type')).toContain('application/problem+json');
      expect(await result.json()).toMatchObject({
        code: 'competence_closed',
        title: 'This competence is closed. An administrator must reopen it before changes can be made.',
      });
    }

    const stored = await setup.query<{ readonly id: string; readonly status: string; readonly note: string | null; readonly deleted_at: Date | null }>(
      'SELECT id, status, note, deleted_at FROM transactions WHERE id = ANY($1::uuid[]) ORDER BY id',
      [[paidId, pendingId, plannedId]],
    );
    expect(stored.rows).toHaveLength(3);
    expect(stored.rows.every(({ deleted_at }) => deleted_at === null)).toBe(true);
    expect(stored.rows.find(({ id }) => id === paidId)).toMatchObject({ status: 'paid', note: null });
    expect(stored.rows.find(({ id }) => id === pendingId)?.status).toBe('pending');
    expect(stored.rows.find(({ id }) => id === plannedId)?.status).toBe('planned');
    const deniedAudit = await setup.query<{ readonly count: string }>(
      `SELECT count(*) FROM audit_events
       WHERE entity_type = 'transactions' AND entity_id = ANY($1::uuid[]) AND action <> 'INSERT'`,
      [[paidId, pendingId, plannedId]],
    );
    expect(deniedAudit.rows[0]?.count).toBe('0');

    const openPeriod = await createTransaction(apiRequest('/api/v1/transactions', memberId, { method: 'POST', body: JSON.stringify({
      householdId, description: 'Open competence transaction', type: 'expense', amountCents: 100,
      competence: '2026-07', responsibleParty: 'shared', status: 'pending', accountId,
    }) }));
    expect(openPeriod.status).toBe(201);
    const openTransactionId = (await openPeriod.json() as { readonly id: string }).id;
    const openAudit = await setup.query<{ readonly count: string }>(
      `SELECT count(*) FROM audit_events WHERE entity_type = 'transactions' AND entity_id = $1 AND action = 'INSERT'`,
      [openTransactionId],
    );
    expect(openAudit.rows[0]?.count).toBe('1');
    const moveIntoClosedCompetence = await updateTransaction(apiRequest(
      `/api/v1/transactions/${openTransactionId}?householdId=${householdId}`, memberId, {
        method: 'PATCH', body: JSON.stringify({ competence }),
      }), { params: Promise.resolve({ id: openTransactionId }) });
    expect(moveIntoClosedCompetence.status).toBe(409);
    const otherHouseholdId = randomUUID();
    const otherMemberId = randomUUID();
    await setup.query("INSERT INTO households (id, name) VALUES ($1, 'Other open household')", [otherHouseholdId]);
    await setup.query("INSERT INTO household_members (household_id, user_id, role) VALUES ($1, $2, 'member')", [otherHouseholdId, otherMemberId]);
    const otherHouseholdWrite = await createTransaction(apiRequest('/api/v1/transactions', otherMemberId, { method: 'POST', body: JSON.stringify({
      householdId: otherHouseholdId, description: 'Other household transaction', type: 'expense', amountCents: 100,
      competence, responsibleParty: 'shared', status: 'pending',
    }) }));
    expect(otherHouseholdWrite.status).toBe(201);

    const reopen = await reopenMonthlyPeriod(apiRequest('/api/v1/monthly-close/reopen', administratorId, {
      method: 'POST', body: JSON.stringify({ householdId, competence, reason: 'Synthetic guard test reopen' }),
    }));
    expect(reopen.status).toBe(200);
    const reopenedPeriod = await createTransaction(apiRequest('/api/v1/transactions', memberId, { method: 'POST', body: JSON.stringify({
      householdId, description: 'Reopened competence transaction', type: 'expense', amountCents: 100,
      competence, responsibleParty: 'shared', status: 'pending', accountId,
    }) }));
    expect(reopenedPeriod.status).toBe(201);
  });

  it('guards Food budgets and account openings by their affected closed competences', async () => {
    const householdId = randomUUID();
    const administratorId = randomUUID();
    const memberId = randomUUID();
    await setup.query("INSERT INTO households (id, name) VALUES ($1, 'Closed configuration guard household')", [householdId]);
    await setup.query("INSERT INTO household_members (household_id, user_id, role) VALUES ($1, $2, 'administrator'), ($1, $3, 'member')",
      [householdId, administratorId, memberId]);
    await createVerifiedAssetAccount(householdId);
    const competence = '2026-08';
    expect((await closeMonthlyPeriod(apiRequest('/api/v1/monthly-close/close', memberId, {
      method: 'POST', body: JSON.stringify({ householdId, competence }),
    }))).status).toBe(201);

    const closedBudget = await saveFoodBudget(apiRequest('/api/v1/food-budget', administratorId, {
      method: 'PUT', body: JSON.stringify({ householdId, competence, limitCents: 12_000 }),
    }));
    expect(closedBudget.status).toBe(409);
    expect(await closedBudget.json()).toMatchObject({ code: 'competence_closed' });
    expect((await setup.query('SELECT competence FROM food_budgets WHERE household_id = $1 AND competence = DATE \'2026-08-01\'', [householdId])).rows)
      .toEqual([]);
    expect((await saveFoodBudget(apiRequest('/api/v1/food-budget', administratorId, {
      method: 'PUT', body: JSON.stringify({ householdId, competence: '2026-07', limitCents: 10_000 }),
    }))).status).toBe(200);

    const createOpeningAccount = async (name: string): Promise<string> => {
      const response = await createAccount(apiRequest('/api/v1/accounts', administratorId, {
        method: 'POST', body: JSON.stringify({ householdId, name, type: 'checking', balanceClass: 'asset' }),
      }));
      expect(response.status).toBe(201);
      return (await response.json() as { readonly id: string }).id;
    };
    const impactedAccountId = await createOpeningAccount('Opening affects closed period');
    const blockedOpening = await confirmAccountOpening(apiRequest(
      `/api/v1/accounts/${impactedAccountId}/opening?householdId=${householdId}`, administratorId, {
        method: 'POST', body: JSON.stringify({ asOfDate: '2020-01-01', balanceCents: 500 }),
      }), { params: Promise.resolve({ id: impactedAccountId }) });
    expect(blockedOpening.status).toBe(409);
    expect(await blockedOpening.json()).toMatchObject({ code: 'competence_closed' });
    expect((await setup.query('SELECT id FROM account_opening_snapshots WHERE household_id = $1 AND account_id = $2',
      [householdId, impactedAccountId])).rows).toHaveLength(0);

    const laterAccountId = await createOpeningAccount('Opening after closed period');
    const laterOpening = await confirmAccountOpening(apiRequest(
      `/api/v1/accounts/${laterAccountId}/opening?householdId=${householdId}`, administratorId, {
        method: 'POST', body: JSON.stringify({ asOfDate: '2026-09-01', balanceCents: 500 }),
      }), { params: Promise.resolve({ id: laterAccountId }) });
    expect(laterOpening.status).toBe(201);

    expect((await reopenMonthlyPeriod(apiRequest('/api/v1/monthly-close/reopen', administratorId, {
      method: 'POST', body: JSON.stringify({ householdId, competence, reason: 'Synthetic opening guard test reopen' }),
    }))).status).toBe(200);
    const reopenedOpeningAccountId = await createOpeningAccount('Opening after audited reopen');
    const reopenedOpening = await confirmAccountOpening(apiRequest(
      `/api/v1/accounts/${reopenedOpeningAccountId}/opening?householdId=${householdId}`, administratorId, {
        method: 'POST', body: JSON.stringify({ asOfDate: '2020-01-01', balanceCents: 500 }),
      }), { params: Promise.resolve({ id: reopenedOpeningAccountId }) });
    expect(reopenedOpening.status).toBe(201);
    expect((await saveFoodBudget(apiRequest('/api/v1/food-budget', administratorId, {
      method: 'PUT', body: JSON.stringify({ householdId, competence, limitCents: 12_000 }),
    }))).status).toBe(200);
  });
});

describe('monthly dashboard API', () => {
  it('reads flows and period-end balances from one database snapshot under concurrent commits', async () => {
    const householdId = randomUUID();
    const memberId = randomUUID();
    await setup.query('INSERT INTO households (id, name) VALUES ($1, $2)', [householdId, 'Dashboard snapshot household']);
    await setup.query("INSERT INTO household_members (household_id, user_id, role) VALUES ($1, $2, 'member')", [householdId, memberId]);
    const accountId = await createVerifiedAssetAccount(householdId);
    await setup.query(
      `INSERT INTO transactions (household_id, type, description, amount_cents, accounting_period, settled_at, status, responsible_party, account_id)
       VALUES ($1, 'income', 'Before snapshot', 100, DATE '2026-09-01', TIMESTAMPTZ '2026-09-15T12:00:00Z', 'paid', 'shared', $2)`,
      [householdId, accountId],
    );
    await setup.query(
      `INSERT INTO investment_openings (household_id, as_of_date, balance_cents)
       VALUES ($1, DATE '2026-01-01', 1000)`, [householdId],
    );

    let signalQueryReached!: () => void;
    let resumeDashboardQuery!: () => void;
    const dashboardQueryReached = new Promise<void>((resolve) => { signalQueryReached = resolve; });
    const dashboardQueryGate = new Promise<void>((resolve) => { resumeDashboardQuery = resolve; });
    const clientPrototype = Client.prototype as unknown as { query: (...args: unknown[]) => Promise<unknown> };
    const originalQuery = clientPrototype.query;
    let intercepted = false;
    clientPrototype.query = async function (...args: unknown[]): Promise<unknown> {
      const firstArgument = args[0];
      const queryText = typeof firstArgument === 'string'
        ? firstArgument
        : typeof firstArgument === 'object' && firstArgument !== null && 'text' in firstArgument
          ? String(firstArgument.text)
          : '';
      if (!intercepted && queryText.includes('FROM investment_movements')) {
        intercepted = true;
        signalQueryReached();
        await dashboardQueryGate;
      }
      return originalQuery.apply(this, args);
    };
    try {
      const responsePromise = getMonthlyDashboard(apiRequest(
        `/api/v1/dashboard/monthly?householdId=${householdId}&competence=2026-09`, memberId,
      ));
      await dashboardQueryReached;
      await setup.query('BEGIN');
      try {
        await setup.query(
          `INSERT INTO transactions (household_id, type, description, amount_cents, accounting_period, settled_at, status, responsible_party, account_id)
           VALUES ($1, 'income', 'Concurrent income', 200, DATE '2026-09-01', TIMESTAMPTZ '2026-09-20T12:00:00Z', 'paid', 'shared', $2)`,
          [householdId, accountId],
        );
        await setup.query(
          `INSERT INTO investment_movements (household_id, kind, amount_cents, movement_date, reason)
           VALUES ($1, 'valuation_adjustment', 100, DATE '2026-09-15', 'Concurrent dashboard snapshot')`,
          [householdId],
        );
        await setup.query('COMMIT');
      } catch (error: unknown) {
        await setup.query('ROLLBACK');
        throw error;
      }
      resumeDashboardQuery();

      const response = await responsePromise;
      expect(response.status).toBe(200);
      expect(await response.json()).toMatchObject({ totalIncomeCents: 100, investmentBalanceCents: 0 });
    } finally {
      resumeDashboardQuery();
      clientPrototype.query = originalQuery;
    }
  }, 15_000);

  it('requires membership and rejects malformed, duplicate, or unsupported query parameters', async () => {
    const householdId = randomUUID();
    const memberId = randomUUID();
    await setup.query('INSERT INTO households (id, name) VALUES ($1, $2)', [householdId, 'Sample dashboard household']);
    await setup.query("INSERT INTO household_members (household_id, user_id, role) VALUES ($1, $2, 'member')", [householdId, memberId]);
    const path = `/api/v1/dashboard/monthly?householdId=${householdId}&competence=2026-09`;
    expect((await getMonthlyDashboard(apiRequest(path))).status).toBe(401);
    expect((await getMonthlyDashboard(apiRequest(path, randomUUID()))).status).toBe(404);
    for (const invalidPath of [
      '/api/v1/dashboard/monthly?competence=2026-09',
      `/api/v1/dashboard/monthly?householdId=${householdId}&competence=2026-13`,
      `${path}&competence=2026-10`,
      `${path}&extra=1`,
    ]) {
      expect((await getMonthlyDashboard(apiRequest(invalidPath, memberId))).status).toBe(400);
    }
    const response = await getMonthlyDashboard(apiRequest(path, memberId));
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({
      householdId, competence: '2026-09', totalIncomeCents: 0, totalExpenseCents: 0,
      resultCents: 0, foodExpenseCents: 0, nonFoodExpenseCents: 0, vaultBalanceCents: 0,
      pixOutflowCents: 0, loanOutstandingPrincipalCents: 0,
      investmentBalanceCents: 0, investmentAvailability: 'available',
      forecast: {
        planned: { totalIncomeCents: 0, totalExpenseCents: 0 },
        pending: { totalIncomeCents: 0, totalExpenseCents: 0 },
        remaining: { totalIncomeCents: 0, totalExpenseCents: 0 },
        projected: { totalIncomeCents: 0, totalExpenseCents: 0, resultCents: 0 },
      },
    });
  });

  it('calculates exact monthly flows and period-end stocks inside one household', async () => {
    const householdId = randomUUID();
    const otherHouseholdId = randomUUID();
    const memberId = randomUUID();
    const otherUserId = randomUUID();
    await setup.query('INSERT INTO households (id, name) VALUES ($1, $2), ($3, $4)',
      [householdId, 'Sample dashboard household', otherHouseholdId, 'Other sample dashboard household']);
    await setup.query("INSERT INTO household_members (household_id, user_id, role) VALUES ($1, $2, 'member'), ($3, $4, 'member')",
      [householdId, memberId, otherHouseholdId, otherUserId]);
    const account = await setup.query<{ readonly id: string }>(
      "INSERT INTO accounts (household_id, name, type) VALUES ($1, 'Dashboard account', 'checking') RETURNING id", [householdId]);
    const accountId = account.rows[0]?.id;
    if (accountId === undefined) throw new Error('Expected a dashboard test account');
    const paidAtToday = `${brazilToday()}T12:00:00.000Z`;
    await confirmFixtureAssetAccount(householdId, accountId);
    const categories = await setup.query<{ readonly id: string; readonly name: string }>(
      "INSERT INTO categories (household_id, name, type) VALUES ($1, 'Food', 'expense'), ($1, 'Housing', 'expense') RETURNING id, name", [householdId]);
    const foodId = categories.rows.find((row) => row.name === 'Food')?.id;
    const housingId = categories.rows.find((row) => row.name === 'Housing')?.id;
    await setup.query(
      `INSERT INTO transactions (household_id, type, description, amount_cents, accounting_period, settled_at, status, responsible_party, category_id, account_id)
       VALUES ($1, 'income', 'Sample earnings', 10000, DATE '2026-09-01', $5::timestamptz, 'paid', 'shared', NULL, $4),
              ($1, 'expense', 'Sample groceries', 7000, DATE '2026-09-01', $5::timestamptz, 'paid', 'shared', $2, $4),
              ($1, 'expense', 'Sample rent', 5000, DATE '2026-09-01', $5::timestamptz, 'paid', 'shared', $3, $4),
              ($1, 'expense', 'Sample pending food', 3000, DATE '2026-09-01', NULL, 'pending', 'shared', $2, $4),
              ($1, 'income', 'Sample planned earnings', 4000, DATE '2026-09-01', NULL, 'planned', 'shared', NULL, $4),
              ($1, 'expense', 'Sample planned food', 1000, DATE '2026-09-01', NULL, 'planned', 'shared', $2, $4),
              ($1, 'income', 'Sample cancelled earnings', 9000, DATE '2026-09-01', NULL, 'cancelled', 'shared', NULL, $4),
              ($1, 'expense', 'Sample later food', 8000, DATE '2026-10-01', $5::timestamptz, 'paid', 'shared', $2, $4)`,
      [householdId, foodId, housingId, accountId, paidAtToday]);
    await setup.query(
      `UPDATE transactions SET payment_method = 'pix' WHERE household_id = $1 AND description = 'Sample later food'`,
      [householdId]);
    await setup.query(
      `UPDATE transactions SET payment_method = 'pix' WHERE household_id = $1 AND description = 'Sample groceries'`,
      [householdId]);
    await setup.query(
      `INSERT INTO transactions (household_id, type, description, amount_cents, accounting_period, settled_at, status, responsible_party, payment_method)
       VALUES ($1, 'transfer', 'Sample Pix outflow', 2000, DATE '2026-09-01', $2::timestamptz, 'paid', 'shared', 'pix')`,
      [householdId, paidAtToday]);
    const otherAccountId = await createVerifiedAssetAccount(otherHouseholdId);
    await setup.query(
      `INSERT INTO transactions (household_id, type, description, amount_cents, accounting_period, settled_at, status, responsible_party, account_id)
       VALUES ($1, 'income', 'Other household earnings', 999999, DATE '2026-09-01', $3::timestamptz, 'paid', 'shared', $2)`,
      [otherHouseholdId, otherAccountId, paidAtToday]);
    await setup.query(
      `INSERT INTO vault_movements (household_id, description, direction, amount_cents, movement_date, status, account_id, completed_at, reversed_at, reversal_reason)
       VALUES ($1, 'Earlier contribution', 'contribution', 20000, DATE '2026-08-31', 'completed', $2, clock_timestamp(), NULL, NULL),
              ($1, 'September withdrawal', 'withdrawal', 3000, DATE '2026-09-30', 'completed', $2, clock_timestamp(), NULL, NULL),
              ($1, 'October contribution', 'contribution', 9000, DATE '2026-10-01', 'completed', $2, clock_timestamp(), NULL, NULL),
              ($1, 'Reversed withdrawal', 'withdrawal', 1000, DATE '2026-09-15', 'reversed', $2, clock_timestamp(), clock_timestamp(), 'Sample reversal')`,
      [householdId, accountId]);
    const advances = await setup.query<{ readonly id: string; readonly principal_cents: string }>(
      `INSERT INTO fund_pix_advances (household_id, description, counterparty_name, principal_cents, advance_date, due_date, source_account_id)
       VALUES ($1, 'September advance', 'Sample person', 9000, DATE '2026-09-01', DATE '2026-09-20', $2),
              ($1, 'Earlier advance', 'Sample person', 4000, DATE '2026-08-31', DATE '2026-09-15', $2),
              ($1, 'October advance', 'Sample person', 2000, DATE '2026-10-01', DATE '2026-10-20', $2),
              ($1, 'Cancelled advance', 'Sample person', 3000, DATE '2026-09-30', DATE '2026-10-20', $2)
       RETURNING id, principal_cents::text`, [householdId, accountId]);
    const septemberAdvance = advances.rows.find((row) => row.principal_cents === '9000')?.id;
    const cancelledAdvance = advances.rows.find((row) => row.principal_cents === '3000')?.id;
    if (septemberAdvance === undefined || cancelledAdvance === undefined) throw new Error('Expected dashboard advances');
    await setup.query(
      `UPDATE fund_pix_advances SET status = 'cancelled', cancelled_at = clock_timestamp(), cancellation_reason = 'Sample cancellation'
       WHERE id = $1`, [cancelledAdvance]);
    const reversed = await setup.query<{ readonly id: string }>(
      `INSERT INTO fund_pix_repayments (household_id, advance_id, amount_cents, destination_account_id, paid_at)
       VALUES ($1, $2, 1000, $3, TIMESTAMPTZ '2026-09-12T12:00:00Z') RETURNING id`,
      [householdId, septemberAdvance, accountId]);
    await setup.query(
      `UPDATE fund_pix_repayments SET status = 'reversed', reversed_at = clock_timestamp(), reversal_reason = 'Sample reversal'
       WHERE id = $1`, [reversed.rows[0]?.id]);
    await setup.query(
      `INSERT INTO fund_pix_repayments (household_id, advance_id, amount_cents, destination_account_id, paid_at)
       VALUES ($1, $2, 3000, $3, TIMESTAMPTZ '2026-09-30T12:00:00Z'),
              ($1, $2, 2000, $3, TIMESTAMPTZ '2026-10-01T12:00:00Z')`,
      [householdId, septemberAdvance, accountId]);

    const september = await getMonthlyDashboard(apiRequest(
      `/api/v1/dashboard/monthly?householdId=${householdId}&competence=2026-09`, memberId));
    expect(september.status).toBe(200);
    expect(await september.json()).toEqual({
      householdId, competence: '2026-09', totalIncomeCents: 10000, totalExpenseCents: 12000,
      resultCents: -2000, foodExpenseCents: 7000, nonFoodExpenseCents: 5000, vaultBalanceCents: 17000,
      pixOutflowCents: 9000, loanOutstandingPrincipalCents: 10000,
      investmentBalanceCents: 0, investmentAvailability: 'available',
      forecast: {
        planned: { totalIncomeCents: 4000, totalExpenseCents: 1000 },
        pending: { totalIncomeCents: 0, totalExpenseCents: 3000 },
        remaining: { totalIncomeCents: 4000, totalExpenseCents: 4000 },
        projected: { totalIncomeCents: 14000, totalExpenseCents: 16000, resultCents: -2000 },
      },
    });
    const october = await getMonthlyDashboard(apiRequest(
      `/api/v1/dashboard/monthly?householdId=${householdId}&competence=2026-10`, memberId));
    expect(october.status).toBe(200);
    expect(await october.json()).toMatchObject({
      totalIncomeCents: 0, totalExpenseCents: 8000, resultCents: -8000,
      foodExpenseCents: 8000, nonFoodExpenseCents: 0, vaultBalanceCents: 26000,
      pixOutflowCents: 8000, loanOutstandingPrincipalCents: 10000,
    });
    expect((await getMonthlyDashboard(apiRequest(
      `/api/v1/dashboard/monthly?householdId=${otherHouseholdId}&competence=2026-09`, memberId))).status).toBe(404);
  });

  it('bounds repayment reads at monthly and annual period ends while retaining older payments', async () => {
    const monthlyRoute = readFileSync(new URL('../../src/app/api/v1/dashboard/monthly/route.ts', import.meta.url), 'utf8');
    const annualRoute = readFileSync(new URL('../../src/app/api/v1/dashboard/annual/route.ts', import.meta.url), 'utf8');
    const monthlyRepaymentQuery = monthlyRoute.match(
      /client\.query<RepaymentRow>\(\s*`([\s\S]*?)`,\s*\[householdId, competence\]/,
    )?.[1];
    const annualRepaymentQuery = annualRoute.match(
      /client\.query<RepaymentRow>\(\s*`([\s\S]*?)`,\s*\[householdId, year\]/,
    )?.[1];
    expect(monthlyRepaymentQuery).toBeDefined();
    expect(annualRepaymentQuery).toBeDefined();
    expect(monthlyRepaymentQuery).toMatch(/repayment\.paid_at\s*</i);
    expect(annualRepaymentQuery).toMatch(/repayment\.paid_at\s*</i);
    expect(monthlyRepaymentQuery).toMatch(/AT TIME ZONE 'America\/Sao_Paulo'/i);
    expect(annualRepaymentQuery).toMatch(/AT TIME ZONE 'America\/Sao_Paulo'/i);

    const householdId = randomUUID();
    const memberId = randomUUID();
    await setup.query('INSERT INTO households (id, name) VALUES ($1, $2)', [householdId, 'Repayment period boundary household']);
    await setup.query("INSERT INTO household_members (household_id, user_id, role) VALUES ($1, $2, 'member')", [householdId, memberId]);
    const account = await setup.query<{ readonly id: string }>(
      "INSERT INTO accounts (household_id, name, type) VALUES ($1, 'Repayment boundary account', 'checking') RETURNING id", [householdId],
    );
    await confirmFixtureAssetAccount(householdId, account.rows[0]!.id);
    const advance = await setup.query<{ readonly id: string }>(
      `INSERT INTO fund_pix_advances (household_id, description, counterparty_name, principal_cents, advance_date, due_date, source_account_id)
       VALUES ($1, 'Historical advance', 'Synthetic counterparty', 2000, DATE '2025-01-01', DATE '2025-12-31', $2) RETURNING id`,
      [householdId, account.rows[0]!.id],
    );
    await setup.query(
      `INSERT INTO fund_pix_repayments (household_id, advance_id, amount_cents, destination_account_id, paid_at)
       VALUES ($1, $2, 200, $3, TIMESTAMPTZ '2025-08-31T12:00:00Z'),
              ($1, $2, 300, $3, TIMESTAMPTZ '2026-10-01T02:59:59.999Z'),
              ($1, $2, 400, $3, TIMESTAMPTZ '2026-10-15T12:00:00Z'),
              ($1, $2, 500, $3, TIMESTAMPTZ '2027-01-01T03:00:00Z')`,
      [householdId, advance.rows[0]!.id, account.rows[0]!.id],
    );

    const monthly = await getMonthlyDashboard(apiRequest(
      `/api/v1/dashboard/monthly?householdId=${householdId}&competence=2026-09`, memberId,
    ));
    expect(monthly.status).toBe(200);
    expect(await monthly.json()).toMatchObject({ loanOutstandingPrincipalCents: 1500 });
    const annual = await getAnnualDashboard(apiRequest(
      `/api/v1/dashboard/annual?householdId=${householdId}&year=2026`, memberId,
    ));
    expect(annual.status).toBe(200);
    expect(await annual.json()).toMatchObject({ yearEndBalances: { loanOutstandingPrincipalCents: 1100 } });
  });

  it('validates monthly and annual flow formulas using synthetic aggregates within one cent', async () => {
    type SourcePeriod = {
      readonly competence: string;
      readonly reportedIncomeCents: number;
      readonly sourceExpensesAllStatusesCents: number;
      readonly paidExpensesCents: number;
      readonly paidFoodCents: number;
      readonly unpaidFoodCents: number;
      readonly unpaidOtherExpensesCents: number;
      readonly pixRegisterCents: number;
      readonly paidFoodPixCents: number;
      readonly reportedPixOutflowsCents: number;
    };
    const fixture = JSON.parse(readFileSync(
      new URL('../fixtures/dashboard-reconciliation.json', import.meta.url), 'utf8',
    )) as { readonly periods: readonly SourcePeriod[] };
    const householdId = randomUUID();
    const memberId = randomUUID();
    await setup.query('INSERT INTO households (id, name) VALUES ($1, $2)', [householdId, 'Anonymous aggregate reconciliation']);
    await setup.query("INSERT INTO household_members (household_id, user_id, role) VALUES ($1, $2, 'member')", [householdId, memberId]);
    const categories = await setup.query<{ readonly id: string; readonly name: string }>(
      "INSERT INTO categories (household_id, name, type) VALUES ($1, 'Food', 'expense'), ($1, 'Other', 'expense') RETURNING id, name",
      [householdId],
    );
    const foodId = categories.rows.find((row) => row.name === 'Food')?.id;
    const otherId = categories.rows.find((row) => row.name === 'Other')?.id;
    if (foodId === undefined || otherId === undefined) throw new Error('Expected reconciliation categories');
    const accountId = await createVerifiedAssetAccount(householdId);

    for (const period of fixture.periods) {
      expect(period.paidExpensesCents + period.unpaidFoodCents + period.unpaidOtherExpensesCents)
        .toBe(period.sourceExpensesAllStatusesCents);
      expect(period.pixRegisterCents + period.paidFoodPixCents).toBe(period.reportedPixOutflowsCents);
      expect(period.paidFoodPixCents).toBeLessThanOrEqual(period.paidFoodCents);
      const accountingPeriod = `${period.competence}-01`;
      const settledAt = `${period.competence}-15T12:00:00.000Z`;
      const rows = [
        { type: 'income', amount: period.reportedIncomeCents, status: 'paid', categoryId: null },
        { type: 'expense', amount: period.paidFoodPixCents, status: 'paid', categoryId: foodId, paymentMethod: 'pix' },
        { type: 'expense', amount: period.paidFoodCents - period.paidFoodPixCents, status: 'paid', categoryId: foodId, paymentMethod: null },
        { type: 'expense', amount: period.paidExpensesCents - period.paidFoodCents, status: 'paid', categoryId: otherId, paymentMethod: null },
        { type: 'expense', amount: period.unpaidFoodCents, status: 'pending', categoryId: foodId },
        { type: 'expense', amount: period.unpaidOtherExpensesCents, status: 'pending', categoryId: otherId },
        { type: 'transfer', amount: period.pixRegisterCents, status: 'paid', categoryId: null, paymentMethod: 'pix' },
      ].filter((row) => row.amount > 0);
      for (const row of rows) {
        await setup.query(
          `INSERT INTO transactions (household_id, type, description, amount_cents, accounting_period, settled_at, status, responsible_party, category_id, payment_method, account_id)
           VALUES ($1, $2, 'Anonymous monthly aggregate', $3, $4::date, $5::timestamptz, $6, 'shared', $7, $8, $9)`,
          [householdId, row.type, row.amount, accountingPeriod, row.status === 'paid' ? settledAt : null, row.status, row.categoryId, 'paymentMethod' in row ? row.paymentMethod : null, row.type === 'transfer' ? null : accountId],
        );
      }

      const response = await getMonthlyDashboard(apiRequest(
        `/api/v1/dashboard/monthly?householdId=${householdId}&competence=${period.competence}`, memberId,
      ));
      expect(response.status).toBe(200);
      const actual = await response.json() as {
        readonly totalIncomeCents: number;
      readonly totalExpenseCents: number;
      readonly resultCents: number;
      readonly foodExpenseCents: number;
      readonly nonFoodExpenseCents: number;
      readonly pixOutflowCents: number;
      };
      const expected = {
        totalIncomeCents: period.reportedIncomeCents,
        totalExpenseCents: period.paidExpensesCents,
        resultCents: period.reportedIncomeCents - period.paidExpensesCents,
        foodExpenseCents: period.paidFoodCents,
        nonFoodExpenseCents: period.paidExpensesCents - period.paidFoodCents,
        pixOutflowCents: period.reportedPixOutflowsCents,
      };
      for (const key of Object.keys(expected) as (keyof typeof expected)[]) {
        expect(Math.abs(actual[key] - expected[key]), `${period.competence} ${key} difference in cents`).toBeLessThanOrEqual(1);
      }
    }
    const annualResponse = await getAnnualDashboard(apiRequest(
      `/api/v1/dashboard/annual?householdId=${householdId}&year=2026`, memberId,
    ));
    expect(annualResponse.status).toBe(200);
    type FlowKey = 'totalIncomeCents' | 'totalExpenseCents' | 'resultCents' |
      'foodExpenseCents' | 'pixOutflowCents';
    type Flows = Record<FlowKey, number>;
    const annual = await annualResponse.json() as {
      readonly months: readonly ({ readonly competence: string } & Flows)[];
      readonly flows: Flows;
      readonly investmentAvailability: string;
      readonly yearEndBalances: { readonly investmentBalanceCents: number | null };
    };
    const flowKeys: readonly FlowKey[] = [
      'totalIncomeCents', 'totalExpenseCents', 'resultCents', 'foodExpenseCents', 'pixOutflowCents',
    ];
    expect(fixture.periods.map((period) => period.competence)).toEqual(
      Array.from({ length: 9 }, (_, index) => `2026-${String(index + 1).padStart(2, '0')}`),
    );
    expect(annual.months).toHaveLength(12);
    const expectedSums: Flows = {
      totalIncomeCents: 0, totalExpenseCents: 0, resultCents: 0,
      foodExpenseCents: 0, pixOutflowCents: 0,
    };
    for (const period of fixture.periods) {
      const actual = annual.months.find((month) => month.competence === period.competence);
      expect(actual, `${period.competence} annual month is present`).toBeDefined();
      const expected: Flows = {
        totalIncomeCents: period.reportedIncomeCents,
        totalExpenseCents: period.paidExpensesCents,
        resultCents: period.reportedIncomeCents - period.paidExpensesCents,
        foodExpenseCents: period.paidFoodCents,
        pixOutflowCents: period.reportedPixOutflowsCents,
      };
      for (const key of flowKeys) {
        expectedSums[key] += expected[key];
        expect(Math.abs(actual![key] - expected[key]),
          `${period.competence} annual ${key} difference in cents`).toBeLessThanOrEqual(1);
      }
    }
    for (const month of annual.months.slice(9)) {
      expect(['2026-10', '2026-11', '2026-12']).toContain(month.competence);
      for (const key of flowKeys) expect(month[key], `${month.competence} ${key}`).toBe(0);
    }
    for (const key of flowKeys) {
      expect(Math.abs(annual.flows[key] - expectedSums[key]),
        `2026 included-month annual ${key} difference in cents`).toBeLessThanOrEqual(1);
    }
    // The source has no complete movement histories for stock-balance comparisons.
    expect(annual.investmentAvailability).toBe('available');
    expect(annual.yearEndBalances.investmentBalanceCents).toBe(0);
  });

  it('returns a bounded error when integer-cent aggregation exceeds JavaScript safety', async () => {
    const householdId = randomUUID();
    const memberId = randomUUID();
    await setup.query('INSERT INTO households (id, name) VALUES ($1, $2)', [householdId, 'Sample overflow household']);
    await setup.query("INSERT INTO household_members (household_id, user_id, role) VALUES ($1, $2, 'member')", [householdId, memberId]);
    const accountId = await createVerifiedAssetAccount(householdId);
    await setup.query(
      `INSERT INTO transactions (household_id, type, description, amount_cents, accounting_period, settled_at, status, responsible_party, account_id)
       VALUES ($1, 'income', 'Maximum safe earnings', 9007199254740991, DATE '2026-09-01', TIMESTAMPTZ '2026-09-01T12:00:00Z', 'paid', 'shared', $2),
              ($1, 'income', 'Additional earnings', 1, DATE '2026-09-01', TIMESTAMPTZ '2026-09-01T12:00:00Z', 'paid', 'shared', $2)`,
      [householdId, accountId]);
    const response = await getMonthlyDashboard(apiRequest(
      `/api/v1/dashboard/monthly?householdId=${householdId}&competence=2026-09`, memberId));
    expect(response.status).toBe(422);
  });
});

describe('annual dashboard API', () => {
  it('returns twelve months of filtered flows and consolidated year-end balances', async () => {
    const householdId = randomUUID();
    const otherHouseholdId = randomUUID();
    const memberId = randomUUID();
    await setup.query('INSERT INTO households (id, name) VALUES ($1, $2), ($3, $4)',
      [householdId, 'Annual dashboard household', otherHouseholdId, 'Other annual dashboard household']);
    await setup.query("INSERT INTO household_members (household_id, user_id, role) VALUES ($1, $2, 'member')",
      [householdId, memberId]);
    await setup.query(
      `INSERT INTO household_income_sources (household_id, source_kind, name, category, monthly_net_amount_cents)
       VALUES ($1, 'company', 'Configured business revenue', 'PJ', 500000)`, [householdId]);
    const accounts = await setup.query<{ readonly id: string; readonly household_id: string }>(
      "INSERT INTO accounts (household_id, name, type) VALUES ($1, 'Annual account', 'checking'), ($2, 'Other account', 'checking') RETURNING id, household_id",
      [householdId, otherHouseholdId]);
    const categories = await setup.query<{ readonly id: string; readonly household_id: string }>(
      "INSERT INTO categories (household_id, name, type) VALUES ($1, 'Food', 'expense'), ($2, 'Food', 'expense') RETURNING id, household_id",
      [householdId, otherHouseholdId]);
    const accountId = accounts.rows.find((row) => row.household_id === householdId)?.id;
    const otherAccountId = accounts.rows.find((row) => row.household_id === otherHouseholdId)?.id;
    const foodId = categories.rows.find((row) => row.household_id === householdId)?.id;
    const otherCategoryId = categories.rows.find((row) => row.household_id === otherHouseholdId)?.id;
    if (!accountId || !otherAccountId || !foodId || !otherCategoryId) throw new Error('Expected annual filters');
    const paidAtToday = `${brazilToday()}T12:00:00.000Z`;
    await confirmFixtureAssetAccount(householdId, accountId);
    await confirmFixtureAssetAccount(otherHouseholdId, otherAccountId);
    await setup.query(
      `INSERT INTO transactions (household_id, type, description, amount_cents, accounting_period, settled_at, status, responsible_party, account_id, category_id, payment_method)
       VALUES ($1, 'income', 'Annual income', 1000, DATE '2026-01-01', TIMESTAMPTZ '2026-01-20T12:00:00Z', 'paid', 'he', $2, NULL, NULL),
              ($1, 'expense', 'Annual food', 300, DATE '2026-01-01', TIMESTAMPTZ '2026-01-20T12:00:00Z', 'paid', 'he', $2, $3, 'pix'),
              ($1, 'income', 'Planned earnings', 700, DATE '2026-01-01', NULL, 'planned', 'he', $2, NULL, NULL),
              ($1, 'expense', 'Pending food', 150, DATE '2026-01-01', NULL, 'pending', 'he', $2, $3, 'pix'),
              ($1, 'expense', 'Planned food', 50, DATE '2026-12-01', NULL, 'planned', 'she', NULL, $3, 'pix'),
              ($1, 'expense', 'Cancelled food', 900, DATE '2026-01-01', NULL, 'cancelled', 'he', $2, $3, 'pix'),
              ($1, 'transfer', 'Pending transfer', 600, DATE '2026-01-01', NULL, 'pending', 'he', $2, $3, 'pix'),
              ($1, 'expense', 'Other annual food', 200, DATE '2026-12-01', $4::timestamptz, 'paid', 'she', $2, $3, 'pix'),
              ($1, 'transfer', 'Annual Pix', 100, DATE '2026-12-01', $4::timestamptz, 'paid', 'he', $2, NULL, 'pix')`,
      [householdId, accountId, foodId, paidAtToday]);
    await setup.query(
      `INSERT INTO vault_movements (household_id, description, direction, amount_cents, movement_date, status, account_id, completed_at)
       VALUES ($1, 'Annual contribution', 'contribution', 400, DATE '2026-02-01', 'completed', $2, clock_timestamp())`,
      [householdId, accountId]);
    await setup.query(
      `INSERT INTO transactions (household_id, type, description, amount_cents, accounting_period, status, responsible_party)
       VALUES ($1, 'income', 'Other household planned income', 999999, DATE '2026-01-01', 'planned', 'shared')`,
      [otherHouseholdId]);
    const path = `/api/v1/dashboard/annual?householdId=${householdId}&year=2026`;
    const unfiltered = await getAnnualDashboard(apiRequest(path, memberId));
    expect(unfiltered.status).toBe(200);
    const all = await unfiltered.json() as { readonly months: readonly { competence: string; forecast: { planned: { totalIncomeCents: number; totalExpenseCents: number }; pending: { totalIncomeCents: number; totalExpenseCents: number }; projected: { totalIncomeCents: number; totalExpenseCents: number; resultCents: number } } }[]; readonly flows: { totalIncomeCents: number; totalExpenseCents: number; pixOutflowCents: number }; readonly forecast: { planned: { totalIncomeCents: number; totalExpenseCents: number }; pending: { totalIncomeCents: number; totalExpenseCents: number }; remaining: { totalIncomeCents: number; totalExpenseCents: number }; projected: { totalIncomeCents: number; totalExpenseCents: number; resultCents: number } }; readonly yearEndBalances: { vaultBalanceCents: number; investmentBalanceCents: number | null }; readonly balanceScope: string };
    expect(all.months).toHaveLength(12);
    expect(all.months[0]?.competence).toBe('2026-01');
    expect(all.months[11]?.competence).toBe('2026-12');
    expect(Object.keys(all.months[11] ?? {}).sort()).toEqual([
      'competence', 'foodExpenseCents', 'forecast', 'nonFoodExpenseCents', 'pixOutflowCents',
      'resultCents', 'totalExpenseCents', 'totalIncomeCents',
    ]);
    expect(all.flows).toMatchObject({ totalIncomeCents: 1000, totalExpenseCents: 500, pixOutflowCents: 600 });
    expect(all.months[0]?.forecast).toMatchObject({
      planned: { totalIncomeCents: 700, totalExpenseCents: 0 },
      pending: { totalIncomeCents: 0, totalExpenseCents: 150 },
      projected: { totalIncomeCents: 1700, totalExpenseCents: 450, resultCents: 1250 },
    });
    expect(all.forecast).toEqual({
      planned: { totalIncomeCents: 700, totalExpenseCents: 50 },
      pending: { totalIncomeCents: 0, totalExpenseCents: 150 },
      remaining: { totalIncomeCents: 700, totalExpenseCents: 200 },
      projected: { totalIncomeCents: 1700, totalExpenseCents: 700, resultCents: 1000 },
    });
    expect(all.yearEndBalances).toMatchObject({ vaultBalanceCents: 400, investmentBalanceCents: 0 });
    expect(all.balanceScope).toBe('consolidated_unfiltered');
    const filtered = await getAnnualDashboard(apiRequest(
      `${path}&responsibleParty=he&accountId=${accountId}&categoryId=${foodId}`, memberId));
    expect(filtered.status).toBe(200);
    const selected = await filtered.json() as typeof all;
    expect(selected.flows).toMatchObject({ totalIncomeCents: 0, totalExpenseCents: 300, pixOutflowCents: 300 });
    expect(selected.forecast).toEqual({
      planned: { totalIncomeCents: 0, totalExpenseCents: 0 },
      pending: { totalIncomeCents: 0, totalExpenseCents: 150 },
      remaining: { totalIncomeCents: 0, totalExpenseCents: 150 },
      projected: { totalIncomeCents: 0, totalExpenseCents: 450, resultCents: -450 },
    });
    expect(selected.yearEndBalances).toEqual(all.yearEndBalances);
    expect((await getAnnualDashboard(apiRequest(`${path}&accountId=${otherAccountId}`, memberId))).status).toBe(404);
    expect((await getAnnualDashboard(apiRequest(`${path}&categoryId=${otherCategoryId}`, memberId))).status).toBe(404);
    for (const invalid of [`${path}&year=2026`, `${path}&year=2026-01`, `${path}&accountId=oops`, `${path}&responsibleParty=other`, `${path}&extra=1`]) {
      expect((await getAnnualDashboard(apiRequest(invalid, memberId))).status).toBe(400);
    }
    expect((await getAnnualDashboard(apiRequest(path))).status).toBe(401);
    expect((await getAnnualDashboard(apiRequest(path, randomUUID()))).status).toBe(404);
  });

  it('returns 422 when safe monthly forecast rows overflow in the annual total', async () => {
    const householdId = randomUUID();
    const memberId = randomUUID();
    await setup.query('INSERT INTO households (id, name) VALUES ($1, $2)', [householdId, 'Annual overflow household']);
    await setup.query("INSERT INTO household_members (household_id, user_id, role) VALUES ($1, $2, 'member')",
      [householdId, memberId]);
    await setup.query(
      `INSERT INTO transactions (household_id, type, description, amount_cents, accounting_period, status, responsible_party)
       VALUES ($1, 'income', 'First planned amount', 9007199254740991, DATE '2026-01-01', 'planned', 'shared'),
              ($1, 'income', 'Second planned amount', 1, DATE '2026-02-01', 'planned', 'shared')`,
      [householdId]);
    const response = await getAnnualDashboard(apiRequest(
      `/api/v1/dashboard/annual?householdId=${householdId}&year=2026`, memberId));
    expect(response.status).toBe(422);
  });
});

describe('investment dashboard integration', () => {
  it('shows dated consolidated balances in monthly and annual views without changing ordinary flows', async () => {
    const householdId = randomUUID();
    const memberId = randomUUID();
    await setup.query('INSERT INTO households (id, name) VALUES ($1, $2)', [householdId, 'Investment dashboard household']);
    await setup.query("INSERT INTO household_members (household_id, user_id, role) VALUES ($1, $2, 'member')", [householdId, memberId]);
    const account = await setup.query<{ readonly id: string }>("INSERT INTO accounts (household_id, name, type) VALUES ($1, 'Investment funding', 'checking') RETURNING id", [householdId]);
    const accountId = account.rows[0]!.id;
    const monthly = (competence: string) => getMonthlyDashboard(apiRequest(`/api/v1/dashboard/monthly?householdId=${householdId}&competence=${competence}`, memberId));
    await confirmFixtureAssetAccount(householdId, accountId);
    const annual = (suffix = '') => getAnnualDashboard(apiRequest(`/api/v1/dashboard/annual?householdId=${householdId}&year=2026${suffix}`, memberId));
    expect(await (await annual()).json()).toMatchObject({
      investmentAvailability: 'available',
      investmentBalanceByCompetence: Array.from({ length: 12 }, (_, index) => ({ competence: `2026-${String(index + 1).padStart(2, '0')}`, balanceCents: 0 })),
    });
    expect((await createInvestmentOpening(apiRequest('/api/v1/investments/opening', memberId, {
      method: 'POST', headers: { 'idempotency-key': 'dashboard-opening' }, body: JSON.stringify({ householdId, asOfDate: '2026-01-31', balanceCents: 1000 }),
    }))).status).toBe(201);
    const record = async (kind: 'contribution' | 'withdrawal' | 'valuation_adjustment', amountCents: number, movementDate: string, key: string) => createInvestmentMovement(apiRequest('/api/v1/investments/movements', memberId, {
      method: 'POST', headers: { 'idempotency-key': key }, body: JSON.stringify({ householdId, kind, amountCents, movementDate, reason: 'Dashboard fixture', ...(kind === 'contribution' ? { investmentName: 'Bond', sourceAccountId: accountId } : kind === 'withdrawal' ? { destinationAccountId: accountId } : {}) }),
    }));
    expect((await record('contribution', 200, '2026-02-28', 'dashboard-february')).status).toBe(201);
    expect((await record('valuation_adjustment', 50, '2026-03-15', 'dashboard-march')).status).toBe(201);
    const reversed = await record('contribution', 400, '2026-02-15', 'dashboard-reversed');
    expect(reversed.status).toBe(201);
    const reversedId = (await reversed.json() as { readonly id: string }).id;
    expect((await reverseInvestmentMovement(apiRequest(`/api/v1/investments/movements/${reversedId}/reverse`, memberId, {
      method: 'POST', headers: { 'idempotency-key': 'dashboard-reversal' }, body: JSON.stringify({ householdId, reason: 'Fixture correction' }),
    }), { params: Promise.resolve({ id: reversedId }) })).status).toBe(200);
    expect((await record('withdrawal', 100, '2026-06-30', 'dashboard-june')).status).toBe(201);

    for (const [competence, balanceCents, availability] of [
      ['2025-12', 0, 'available'], ['2026-01', 0, 'available'],
      ['2026-02', 200, 'available'], ['2026-03', 250, 'available'],
      ['2026-06', 150, 'available'], ['2027-01', 150, 'available'],
    ] as const) {
      const response = await monthly(competence);
      expect(response.status).toBe(200);
      expect(await response.json()).toMatchObject({ investmentBalanceCents: balanceCents, investmentAvailability: availability, totalIncomeCents: 0, totalExpenseCents: 0, resultCents: 0 });
    }
    const response = await annual();
    expect(response.status).toBe(200);
    const all = await response.json() as { readonly investmentBalanceByCompetence: readonly { competence: string; balanceCents: number | null }[]; readonly yearEndBalances: { readonly investmentBalanceCents: number | null }; readonly flows: { readonly totalIncomeCents: number; readonly totalExpenseCents: number; readonly resultCents: number } };
    expect(all.investmentBalanceByCompetence).toEqual([
      0, 200, 250, 250, 250, 150, 150, 150, 150, 150, 150, 150,
    ].map((balanceCents, index) => ({
      competence: `2026-${String(index + 1).padStart(2, '0')}`, balanceCents,
    })));
    expect(all.yearEndBalances.investmentBalanceCents).toBe(150);
    expect(all.flows).toMatchObject({ totalIncomeCents: 0, totalExpenseCents: 0, resultCents: 0 });
    const filtered = await annual(`&responsibleParty=he&accountId=${accountId}`);
    expect(filtered.status).toBe(200);
    expect(await filtered.json()).toMatchObject({ investmentBalanceByCompetence: all.investmentBalanceByCompetence, yearEndBalances: all.yearEndBalances });
  });
});

describe('Fund/Pix receivable API', () => {
  it('records advances before the opening snapshot without duplicating the account balance', async () => {
    const householdId = randomUUID();
    const memberId = randomUUID();
    await setup.query('INSERT INTO households (id, name) VALUES ($1, $2)', [householdId, 'Historical loan household']);
    await setup.query("INSERT INTO household_members (household_id, user_id, role) VALUES ($1, $2, 'member')", [householdId, memberId]);
    const account = await setup.query<{ readonly id: string }>(
      "INSERT INTO accounts (household_id, name, type, balance_class) VALUES ($1, 'Historical loan account', 'checking', 'asset') RETURNING id", [householdId],
    );
    const accountId = account.rows[0]!.id;
    await setup.query(
      "INSERT INTO account_opening_snapshots (household_id, account_id, balance_cents, as_of_date, actor_user_id) VALUES ($1, $2, 50000, DATE '2026-10-02', $3)",
      [householdId, accountId, randomUUID()],
    );

    const historical = await createFundPix(apiRequest('/api/v1/fund-pix', memberId, {
      method: 'POST', headers: { 'idempotency-key': 'historical-loan-create' },
      body: JSON.stringify({ householdId, description: 'Historical advance', counterpartyName: 'Sample person', principalCents: 10000, advanceDate: '2026-06-29', dueDate: null, sourceAccountId: accountId }),
    }));
    expect(historical.status).toBe(201);
    expect(await historical.json()).toMatchObject({ accountImpactCents: 0, sourceAccountId: accountId });

    const current = await createFundPix(apiRequest('/api/v1/fund-pix', memberId, {
      method: 'POST', headers: { 'idempotency-key': 'current-loan-create' },
      body: JSON.stringify({ householdId, description: 'Current advance', counterpartyName: 'Sample person', principalCents: 10000, advanceDate: '2026-10-04', dueDate: null, sourceAccountId: accountId }),
    }));
    expect(current.status).toBe(201);
    expect(await current.json()).toMatchObject({ accountImpactCents: -10000, sourceAccountId: accountId });

    const postings = await setup.query<{ readonly count: string }>(
      "SELECT count(*)::text AS count FROM account_postings WHERE household_id = $1 AND source_type = 'fund_pix_advance'",
      [householdId],
    );
    expect(postings.rows[0]?.count).toBe('1');
  });

  it('accepts repayments into accounts snapshotted on the same day without duplicating the balance', async () => {
    const householdId = randomUUID();
    const memberId = randomUUID();
    await setup.query('INSERT INTO households (id, name) VALUES ($1, $2)', [householdId, 'Same-day repayment household']);
    await setup.query("INSERT INTO household_members (household_id, user_id, role) VALUES ($1, $2, 'member')", [householdId, memberId]);
    const account = await setup.query<{ readonly id: string }>(
      "INSERT INTO accounts (household_id, name, type, balance_class) VALUES ($1, 'Same-day account', 'checking', 'asset') RETURNING id", [householdId],
    );
    const accountId = account.rows[0]!.id;
    await setup.query(
      "INSERT INTO account_opening_snapshots (household_id, account_id, balance_cents, as_of_date, actor_user_id) VALUES ($1, $2, 50000, DATE '2026-10-05', $3)",
      [householdId, accountId, randomUUID()],
    );
    const advance = await createFundPix(apiRequest('/api/v1/fund-pix', memberId, {
      method: 'POST', headers: { 'idempotency-key': 'same-day-repayment-advance' },
      body: JSON.stringify({ householdId, description: 'Older advance', counterpartyName: 'Sample person', principalCents: 10000, advanceDate: '2026-10-04', dueDate: null, sourceAccountId: accountId }),
    }));
    expect(advance.status).toBe(201);
    const advanceId = (await advance.json() as { readonly id: string }).id;

    const repayment = await repayFundPix(apiRequest(`/api/v1/fund-pix/${advanceId}/repayments`, memberId, {
      method: 'POST', headers: { 'idempotency-key': 'same-day-repayment-create' },
      body: JSON.stringify({ householdId, amountCents: 2500, paidAt: '2026-10-05', destinationAccountId: accountId }),
    }), { params: Promise.resolve({ id: advanceId }) });
    expect(repayment.status).toBe(201);
    expect(await repayment.json()).toMatchObject({ accountImpactCents: 0, destinationAccountId: accountId });

    const listed = await listFundPix(apiRequest(`/api/v1/fund-pix?householdId=${householdId}`, memberId));
    expect(await listed.json()).toMatchObject({ items: [{ repayments: [{ accountImpactCents: 0 }] }] });
    const postings = await setup.query<{ readonly count: string }>(
      "SELECT count(*)::text AS count FROM account_postings WHERE household_id = $1 AND source_type IN ('fund_pix_advance', 'fund_pix_repayment')",
      [householdId],
    );
    expect(postings.rows[0]?.count).toBe('0');
  });

  it('permanently removes completed and cancelled records with their financial history', async () => {
    const householdId = randomUUID();
    const memberId = randomUUID();
    await setup.query('INSERT INTO households (id, name) VALUES ($1, $2)', [householdId, 'Sample removed loan household']);
    await setup.query("INSERT INTO household_members (household_id, user_id, role) VALUES ($1, $2, 'member')", [householdId, memberId]);
    const account = await setup.query<{ readonly id: string }>(
      "INSERT INTO accounts (household_id, name, type) VALUES ($1, 'Sample remove account', 'checking') RETURNING id", [householdId],
    );
    const accountId = account.rows[0]!.id;
    await confirmFixtureAssetAccount(householdId, accountId);

    const create = async (description: string, key: string) => {
      const response = await createFundPix(apiRequest('/api/v1/fund-pix', memberId, {
        method: 'POST', headers: { 'idempotency-key': key },
        body: JSON.stringify({ householdId, description, counterpartyName: 'Sample person', principalCents: 1000, advanceDate: '2026-10-04', dueDate: null, sourceAccountId: accountId }),
      }));
      return await response.json() as { readonly id: string };
    };
    const completed = await create('Completed sample', 'fund-pix-remove-completed-create');
    const repayment = await repayFundPix(apiRequest(`/api/v1/fund-pix/${completed.id}/repayments`, memberId, {
      method: 'POST', headers: { 'idempotency-key': 'fund-pix-remove-completed-repayment' },
      body: JSON.stringify({ householdId, amountCents: 1000, paidAt: brazilToday(), destinationAccountId: accountId }),
    }), { params: Promise.resolve({ id: completed.id }) });
    expect(repayment.status).toBe(201);

    const cancelled = await create('Cancelled sample', 'fund-pix-remove-cancelled-create');
    const cancellation = await cancelFundPix(apiRequest(`/api/v1/fund-pix/${cancelled.id}/cancel`, memberId, {
      method: 'POST', headers: { 'idempotency-key': 'fund-pix-remove-cancelled-cancel' },
      body: JSON.stringify({ householdId, reason: 'Sample cancellation' }),
    }), { params: Promise.resolve({ id: cancelled.id }) });
    expect(cancellation.status).toBe(200);

    const relatedHistoryIds = await setup.query<{ readonly id: string }>(
      'SELECT id FROM fund_pix_repayments WHERE household_id = $1 AND advance_id = $2 UNION ALL SELECT $3::uuid',
      [householdId, completed.id, cancelled.id],
    );
    const postingIds = await setup.query<{ readonly id: string }>(
      `SELECT id FROM account_postings WHERE household_id = $1
       AND ((source_type = 'fund_pix_advance' AND source_id IN ($2, $3))
         OR (source_type = 'fund_pix_repayment' AND source_id IN (SELECT id FROM fund_pix_repayments WHERE advance_id = $2)))`,
      [householdId, completed.id, cancelled.id],
    );

    for (const [id, key] of [[completed.id, 'completed'], [cancelled.id, 'cancelled']] as const) {
      const requestBody = { householdId };
      const removed = await removeFundPix(apiRequest(`/api/v1/fund-pix/${id}/remove`, memberId, {
        method: 'POST', headers: { 'idempotency-key': `fund-pix-remove-${key}` },
        body: JSON.stringify(requestBody),
      }), { params: Promise.resolve({ id }) });
      expect(removed.status).toBe(200);
      expect(await removed.json()).toMatchObject({ id, removed: true });
      const replay = await removeFundPix(apiRequest(`/api/v1/fund-pix/${id}/remove`, memberId, {
        method: 'POST', headers: { 'idempotency-key': `fund-pix-remove-${key}` }, body: JSON.stringify(requestBody),
      }), { params: Promise.resolve({ id }) });
      expect(replay.status).toBe(200);
      expect(await replay.json()).toMatchObject({ id, removed: true });
    }

    const list = await listFundPix(apiRequest(`/api/v1/fund-pix?householdId=${householdId}`, memberId));
    expect(await list.json()).toMatchObject({ items: [], totalOutstandingCents: 0 });
    const preserved = await setup.query<{ readonly advances: string; readonly repayments: string; readonly postings: string; readonly remove_audits: string }>(
      `SELECT
        (SELECT count(*) FROM fund_pix_advances WHERE household_id = $1 AND id IN ($2, $3))::text AS advances,
        (SELECT count(*) FROM fund_pix_repayments WHERE household_id = $1 AND advance_id = $2)::text AS repayments,
        (SELECT count(*) FROM account_postings WHERE household_id = $1 AND source_type IN ('fund_pix_advance', 'fund_pix_repayment') AND source_id IN ($2, $3))::text AS postings,
        (SELECT count(*) FROM audit_events WHERE household_id = $1 AND entity_id = ANY($4::uuid[])
          OR household_id = $1 AND entity_type = 'account_postings' AND entity_id = ANY($5::uuid[]))::text AS audits`,
      [householdId, completed.id, cancelled.id,
        [completed.id, ...relatedHistoryIds.rows.map((row) => row.id)], postingIds.rows.map((row) => row.id)],
    );
    expect(preserved.rows[0]).toEqual({ advances: '0', repayments: '0', postings: '0', audits: '0' });
  });

  it('refuses permanent removal while any affected competence remains closed', async () => {
    const householdId = randomUUID();
    const memberId = randomUUID();
    await setup.query('INSERT INTO households (id, name) VALUES ($1, $2)', [householdId, 'Sample closed loan household']);
    await setup.query("INSERT INTO household_members (household_id, user_id, role) VALUES ($1, $2, 'member')", [householdId, memberId]);
    const account = await setup.query<{ readonly id: string }>(
      "INSERT INTO accounts (household_id, name, type) VALUES ($1, 'Sample closed account', 'checking') RETURNING id", [householdId],
    );
    const accountId = account.rows[0]!.id;
    await confirmFixtureAssetAccount(householdId, accountId);
    const created = await createFundPix(apiRequest('/api/v1/fund-pix', memberId, {
      method: 'POST', headers: { 'idempotency-key': 'fund-pix-closed-remove-create' },
      body: JSON.stringify({ householdId, description: 'Closed sample', counterpartyName: 'Sample person', principalCents: 1000, advanceDate: '2026-10-04', dueDate: null, sourceAccountId: accountId }),
    }));
    const advance = await created.json() as { readonly id: string };
    await asMember(memberId, async () => {
      await runtime.query(
        `INSERT INTO monthly_close_revisions (household_id, competence, revision, snapshot, closed_by)
         VALUES ($1, DATE '2026-10-01', 1, '{}'::jsonb, $2)`, [householdId, memberId],
      );
    });

    const removed = await removeFundPix(apiRequest(`/api/v1/fund-pix/${advance.id}/remove`, memberId, {
      method: 'POST', headers: { 'idempotency-key': 'fund-pix-closed-remove-attempt' }, body: JSON.stringify({ householdId }),
    }), { params: Promise.resolve({ id: advance.id }) });
    expect(removed.status).toBe(409);
    expect(await listFundPix(apiRequest(`/api/v1/fund-pix?householdId=${householdId}`, memberId))).toMatchObject({ status: 200 });
    const stillExists = await setup.query<{ readonly count: string }>(
      'SELECT count(*)::text AS count FROM fund_pix_advances WHERE household_id = $1 AND id = $2', [householdId, advance.id],
    );
    expect(stillExists.rows[0]?.count).toBe('1');
  });

  it('edits all advance terms with ledger reversals while preserving repayments and rejecting an undersized principal', async () => {
    const householdId = randomUUID();
    const memberId = randomUUID();
    await setup.query('INSERT INTO households (id, name) VALUES ($1, $2)', [householdId, 'Sample edited Fund Pix household']);
    await setup.query("INSERT INTO household_members (household_id, user_id, role) VALUES ($1, $2, 'member')", [householdId, memberId]);
    const account = await setup.query<{ readonly id: string }>(
      "INSERT INTO accounts (household_id, name, type) VALUES ($1, 'Sample editable account', 'checking') RETURNING id", [householdId],
    );
    const accountId = account.rows[0]!.id;
    await confirmFixtureAssetAccount(householdId, accountId);
    const created = await createFundPix(apiRequest('/api/v1/fund-pix', memberId, {
      method: 'POST', headers: { 'idempotency-key': 'fund-pix-edit-create' },
      body: JSON.stringify({ householdId, description: 'Original', counterpartyName: 'Original person', principalCents: 10_000, advanceDate: '2026-10-04', dueDate: null, sourceAccountId: accountId }),
    }));
    const advance = await created.json() as { readonly id: string };
    const repaymentDate = brazilToday();
    const repayment = await repayFundPix(apiRequest(`/api/v1/fund-pix/${advance.id}/repayments`, memberId, {
      method: 'POST', headers: { 'idempotency-key': 'fund-pix-edit-repayment' },
      body: JSON.stringify({ householdId, amountCents: 2_500, paidAt: repaymentDate, destinationAccountId: accountId }),
    }), { params: Promise.resolve({ id: advance.id }) });
    expect(repayment.status).toBe(201);

    const updated = await updateFundPix(apiRequest(`/api/v1/fund-pix/${advance.id}`, memberId, {
      method: 'PATCH', headers: { 'idempotency-key': 'fund-pix-edit-terms' },
      body: JSON.stringify({ householdId, description: 'Updated', counterpartyName: 'Updated person', principalCents: 15_000, advanceDate: '2026-10-05', dueDate: null, sourceAccountId: accountId }),
    }), { params: Promise.resolve({ id: advance.id }) });
    expect(updated.status).toBe(200);

    const listed = await listFundPix(apiRequest(`/api/v1/fund-pix?householdId=${householdId}`, memberId));
    expect(await listed.json()).toMatchObject({ items: [{ id: advance.id, description: 'Updated', counterpartyName: 'Updated person', principalCents: 15_000, outstandingCents: 12_500, status: 'partially_repaid', repayments: [{ amountCents: 2_500, status: 'paid' }] }] });
    const postings = await setup.query<{ readonly revision_count: string; readonly total_cents: string; readonly reversal_count: string }>(
      `SELECT count(*)::text AS revision_count, sum(amount_cents)::text AS total_cents,
         count(*) FILTER (WHERE reversal_of IS NOT NULL)::text AS reversal_count
       FROM account_postings WHERE household_id = $1 AND source_type = 'fund_pix_advance' AND source_id = $2`,
      [householdId, advance.id],
    );
    expect(postings.rows[0]).toEqual({ revision_count: '3', total_cents: '-15000', reversal_count: '1' });

    const tooSmall = await updateFundPix(apiRequest(`/api/v1/fund-pix/${advance.id}`, memberId, {
      method: 'PATCH', headers: { 'idempotency-key': 'fund-pix-edit-too-small' },
      body: JSON.stringify({ householdId, description: 'Updated', counterpartyName: 'Updated person', principalCents: 2_499, advanceDate: '2026-10-05', dueDate: null, sourceAccountId: accountId }),
    }), { params: Promise.resolve({ id: advance.id }) });
    expect(tooSmall.status).toBe(409);
  });

  it('records actual advances and repayments, reverses repayment, and cancels only after reversal', async () => {
    const householdId = randomUUID();
    const memberId = randomUUID();
    await setup.query('INSERT INTO households (id, name) VALUES ($1, $2)', [householdId, 'Sample Fund Pix household']);
    await setup.query("INSERT INTO household_members (household_id, user_id, role) VALUES ($1, $2, 'member')", [householdId, memberId]);
    const account = await setup.query<{ readonly id: string }>(
      "INSERT INTO accounts (household_id, name, type) VALUES ($1, 'Sample Fund Pix account', 'checking') RETURNING id",
      [householdId],
    );
    const accountId = account.rows[0]?.id;
    expect(accountId).toBeDefined();
    await confirmFixtureAssetAccount(householdId, accountId!);

    const missingAccount = await createFundPix(apiRequest('/api/v1/fund-pix', memberId, {
      method: 'POST', headers: { 'idempotency-key': 'fund-pix-missing-account' },
      body: JSON.stringify({ householdId, description: 'Sample advance', counterpartyName: 'Sample friend', principalCents: 10_000, advanceDate: '2026-09-01', dueDate: '2026-11-01' }),
    }));
    expect(missingAccount.status).toBe(400);

    const created = await createFundPix(apiRequest('/api/v1/fund-pix', memberId, {
      method: 'POST', headers: { 'idempotency-key': 'fund-pix-advance' },
      body: JSON.stringify({ householdId, description: 'Sample advance', counterpartyName: 'Sample friend', principalCents: 10_000, advanceDate: '2026-09-01', dueDate: '2026-11-01', sourceAccountId: accountId }),
    }));
    expect(created.status).toBe(201);
    const advance = await created.json() as { readonly id: string; readonly status: string; readonly outstandingCents: number; readonly accountImpactCents: number };
    expect(advance).toMatchObject({ status: 'open', outstandingCents: 10_000, accountImpactCents: -10_000 });
    const advanceReplay = await createFundPix(apiRequest('/api/v1/fund-pix', memberId, {
      method: 'POST', headers: { 'idempotency-key': 'fund-pix-advance' },
      body: JSON.stringify({ householdId, description: 'Sample advance', counterpartyName: 'Sample friend', principalCents: 10_000, advanceDate: '2026-09-01', dueDate: '2026-11-01', sourceAccountId: accountId }),
    }));
    expect(advanceReplay.status).toBe(201);
    expect(await advanceReplay.json()).toMatchObject({ id: advance.id });

    const overpayment = await repayFundPix(apiRequest(`/api/v1/fund-pix/${advance.id}/repayments`, memberId, {
      method: 'POST', headers: { 'idempotency-key': 'fund-pix-overpayment' },
      body: JSON.stringify({ householdId, amountCents: 10_001, paidAt: '2026-09-10', destinationAccountId: accountId }),
    }), { params: Promise.resolve({ id: advance.id }) });
    expect(overpayment.status).toBe(409);

    const repaymentResponse = await repayFundPix(apiRequest(`/api/v1/fund-pix/${advance.id}/repayments`, memberId, {
      method: 'POST', headers: { 'idempotency-key': 'fund-pix-repayment' },
      body: JSON.stringify({ householdId, amountCents: 4_000, paidAt: '2026-09-10', destinationAccountId: accountId }),
    }), { params: Promise.resolve({ id: advance.id }) });
    expect(repaymentResponse.status).toBe(201);
    const repayment = await repaymentResponse.json() as { readonly id: string; readonly accountImpactCents: number };
    expect(repayment.accountImpactCents).toBe(4_000);
    const repaymentReplay = await repayFundPix(apiRequest(`/api/v1/fund-pix/${advance.id}/repayments`, memberId, {
      method: 'POST', headers: { 'idempotency-key': 'fund-pix-repayment' },
      body: JSON.stringify({ householdId, amountCents: 4_000, paidAt: '2026-09-10', destinationAccountId: accountId }),
    }), { params: Promise.resolve({ id: advance.id }) });
    expect(repaymentReplay.status).toBe(201);
    expect(await repaymentReplay.json()).toMatchObject({ id: repayment.id });

    const partiallyRepaid = await listFundPix(apiRequest(`/api/v1/fund-pix?householdId=${householdId}`, memberId));
    expect(await partiallyRepaid.json()).toMatchObject({ items: [{ id: advance.id, status: 'partially_repaid', outstandingCents: 6_000 }] });

    const prematureCancel = await cancelFundPix(apiRequest(`/api/v1/fund-pix/${advance.id}/cancel`, memberId, {
      method: 'POST', headers: { 'idempotency-key': 'fund-pix-premature-cancel', 'content-type': 'application/json' }, body: JSON.stringify({ householdId, reason: 'Sample cancellation attempt' }),
    }), { params: Promise.resolve({ id: advance.id }) });
    expect(prematureCancel.status).toBe(409);

    const reversed = await reverseFundPixRepayment(apiRequest(`/api/v1/fund-pix/${advance.id}/repayments/${repayment.id}/reverse`, memberId, {
      method: 'POST', headers: { 'idempotency-key': 'fund-pix-reverse', 'content-type': 'application/json' },
      body: JSON.stringify({ householdId, reason: 'Sample repayment correction' }),
    }), { params: Promise.resolve({ id: advance.id, repaymentId: repayment.id }) });
    expect(reversed.status).toBe(200);

    const afterReversal = await listFundPix(apiRequest(`/api/v1/fund-pix?householdId=${householdId}`, memberId));
    expect(await afterReversal.json()).toMatchObject({ items: [{ id: advance.id, status: 'open', outstandingCents: 10_000, repayments: [{ id: repayment.id, status: 'reversed' }] }] });

    const cancelled = await cancelFundPix(apiRequest(`/api/v1/fund-pix/${advance.id}/cancel`, memberId, {
      method: 'POST', headers: { 'idempotency-key': 'fund-pix-cancel', 'content-type': 'application/json' }, body: JSON.stringify({ householdId, reason: 'Sample advance cancelled after repayment reversal' }),
    }), { params: Promise.resolve({ id: advance.id }) });
    expect(cancelled.status).toBe(200);

    const hidden = await listFundPix(apiRequest(`/api/v1/fund-pix?householdId=${householdId}`, randomUUID()));
    expect(hidden.status).toBe(404);
    const audit = await getFundPixAudit(apiRequest(`/api/v1/fund-pix/${advance.id}/audit?householdId=${householdId}`, memberId), { params: Promise.resolve({ id: advance.id }) });
    expect(audit.status).toBe(200);
    expect((await audit.json() as { readonly items: readonly unknown[] }).items.length).toBeGreaterThanOrEqual(3);
  });

  it('serializes concurrent repayments so their combined value cannot exceed principal', async () => {
    const householdId = randomUUID();
    const memberId = randomUUID();
    await setup.query('INSERT INTO households (id, name) VALUES ($1, $2)', [householdId, 'Sample concurrent Fund Pix household']);
    await setup.query("INSERT INTO household_members (household_id, user_id, role) VALUES ($1, $2, 'member')", [householdId, memberId]);
    const account = await setup.query<{ readonly id: string }>(
      "INSERT INTO accounts (household_id, name, type) VALUES ($1, 'Sample concurrent account', 'checking') RETURNING id",
      [householdId],
    );
    const accountId = account.rows[0]?.id;
    await confirmFixtureAssetAccount(householdId, accountId!);
    const created = await createFundPix(apiRequest('/api/v1/fund-pix', memberId, {
      method: 'POST', headers: { 'idempotency-key': 'fund-pix-concurrent-advance' },
      body: JSON.stringify({ householdId, description: 'Sample concurrent advance', counterpartyName: 'Sample counterparty', principalCents: 5_000, advanceDate: '2026-09-01', dueDate: '2026-10-01', sourceAccountId: accountId }),
    }));
    const advance = await created.json() as { readonly id: string };
    const results = await Promise.all([1, 2].map((index) => repayFundPix(apiRequest(`/api/v1/fund-pix/${advance.id}/repayments`, memberId, {
      method: 'POST', headers: { 'idempotency-key': `fund-pix-concurrent-${index}` },
      body: JSON.stringify({ householdId, amountCents: 3_000, paidAt: '2026-09-10', destinationAccountId: accountId }),
    }), { params: Promise.resolve({ id: advance.id }) })));
    expect(results.map((response) => response.status).sort()).toEqual([201, 409]);
    const list = await listFundPix(apiRequest(`/api/v1/fund-pix?householdId=${householdId}`, memberId));
    expect(await list.json()).toMatchObject({ items: [{ id: advance.id, outstandingCents: 2_000 }] });
  });

  it('derives overdue status from the due date and marks the receivable repaid at exact principal', async () => {
    const householdId = randomUUID();
    const memberId = randomUUID();
    await setup.query('INSERT INTO households (id, name) VALUES ($1, $2)', [householdId, 'Sample overdue Fund Pix household']);
    await setup.query("INSERT INTO household_members (household_id, user_id, role) VALUES ($1, $2, 'member')", [householdId, memberId]);
    const account = await setup.query<{ readonly id: string }>(
      "INSERT INTO accounts (household_id, name, type) VALUES ($1, 'Sample overdue account', 'checking') RETURNING id",
      [householdId],
    );
    const accountId = account.rows[0]?.id;
    await confirmFixtureAssetAccount(householdId, accountId!);
    const created = await createFundPix(apiRequest('/api/v1/fund-pix', memberId, {
      method: 'POST', headers: { 'idempotency-key': 'fund-pix-overdue-advance' },
      body: JSON.stringify({ householdId, description: 'Sample old advance', counterpartyName: 'Sample counterparty', principalCents: 5_000, advanceDate: '2026-01-01', dueDate: '2026-02-01', sourceAccountId: accountId }),
    }));
    const advance = await created.json() as { readonly id: string };
    const overdueList = await listFundPix(apiRequest(`/api/v1/fund-pix?householdId=${householdId}`, memberId));
    expect(await overdueList.json()).toMatchObject({ items: [{ id: advance.id, status: 'overdue', outstandingCents: 5_000 }] });
    const paid = await repayFundPix(apiRequest(`/api/v1/fund-pix/${advance.id}/repayments`, memberId, {
      method: 'POST', headers: { 'idempotency-key': 'fund-pix-exact-repayment' },
      body: JSON.stringify({ householdId, amountCents: 5_000, paidAt: '2026-09-27', destinationAccountId: accountId }),
    }), { params: Promise.resolve({ id: advance.id }) });
    expect(paid.status).toBe(201);
    const repaidList = await listFundPix(apiRequest(`/api/v1/fund-pix?householdId=${householdId}`, memberId));
    expect(await repaidList.json()).toMatchObject({ totalOutstandingCents: 0, items: [{ id: advance.id, status: 'repaid', outstandingCents: 0 }] });
    const ordinaryTransactions = await setup.query<{ readonly count: string }>('SELECT count(*)::text AS count FROM transactions WHERE household_id = $1', [householdId]);
    expect(ordinaryTransactions.rows[0]?.count).toBe('0');
  });

  it('keeps Vault and Fund/Pix balances independent for the same household and account', async () => {
    const householdId = randomUUID();
    const memberId = randomUUID();
    await setup.query('INSERT INTO households (id, name) VALUES ($1, $2)', [householdId, 'Sample shared ledger household']);
    await setup.query("INSERT INTO household_members (household_id, user_id, role) VALUES ($1, $2, 'member')", [householdId, memberId]);
    const account = await setup.query<{ readonly id: string }>(
      "INSERT INTO accounts (household_id, name, type, opening_balance_cents) VALUES ($1, 'Sample shared ledger account', 'checking', 100_000) RETURNING id",
      [householdId],
    );
    const accountId = account.rows[0]?.id;
    await confirmFixtureAssetAccount(householdId, accountId!);

    const vaultResponse = await createVaultMovement(apiRequest('/api/v1/vault', memberId, {
      method: 'POST', headers: { 'idempotency-key': 'shared-ledger-vault-contribution' },
      body: JSON.stringify({ householdId, description: 'Sample reserve contribution', direction: 'contribution', amountCents: 2_000, movementDate: '2026-09-27', status: 'completed', accountId }),
    }));
    expect(vaultResponse.status).toBe(201);
    expect(await vaultResponse.json()).toMatchObject({ accountImpactCents: -2_000, status: 'completed' });

    const advanceResponse = await createFundPix(apiRequest('/api/v1/fund-pix', memberId, {
      method: 'POST', headers: { 'idempotency-key': 'shared-ledger-fund-pix-advance' },
      body: JSON.stringify({ householdId, description: 'Sample personal advance', counterpartyName: 'Sample counterparty', principalCents: 5_000, advanceDate: '2026-09-27', dueDate: '2026-10-27', sourceAccountId: accountId }),
    }));
    expect(advanceResponse.status).toBe(201);
    const advance = await advanceResponse.json() as { readonly id: string; readonly accountImpactCents: number };
    expect(advance.accountImpactCents).toBe(-5_000);

    const repaymentResponse = await repayFundPix(apiRequest(`/api/v1/fund-pix/${advance.id}/repayments`, memberId, {
      method: 'POST', headers: { 'idempotency-key': 'shared-ledger-fund-pix-repayment' },
      body: JSON.stringify({ householdId, amountCents: 1_000, paidAt: '2026-09-27', destinationAccountId: accountId }),
    }), { params: Promise.resolve({ id: advance.id }) });
    expect(repaymentResponse.status).toBe(201);
    expect(await repaymentResponse.json()).toMatchObject({ accountImpactCents: 1_000, status: 'paid' });

    const [vaultLedger, receivables] = await Promise.all([
      listVault(apiRequest(`/api/v1/vault?householdId=${householdId}`, memberId)),
      listFundPix(apiRequest(`/api/v1/fund-pix?householdId=${householdId}`, memberId)),
    ]);
    expect(await vaultLedger.json()).toMatchObject({ balanceCents: 2_000, items: [{ accountImpactCents: -2_000 }] });
    expect(await receivables.json()).toMatchObject({ totalOutstandingCents: 4_000, items: [{ status: 'partially_repaid', outstandingCents: 4_000, accountImpactCents: -5_000, repayments: [{ accountImpactCents: 1_000 }] }] });

    const ordinaryTransactions = await setup.query<{ readonly count: string }>('SELECT count(*)::text AS count FROM transactions WHERE household_id = $1', [householdId]);
    expect(ordinaryTransactions.rows[0]?.count).toBe('0');
    const storedAccount = await setup.query<{ readonly opening_balance_cents: string }>('SELECT opening_balance_cents::text FROM accounts WHERE household_id = $1 AND id = $2', [householdId, accountId]);
    expect(storedAccount.rows[0]?.opening_balance_cents).toBe('100000');
  });
});

describe('installment plan API', () => {
  it('generates an anchored plan once with exact cent allocation and household-scoped history', async () => {
    const householdId = randomUUID();
    const memberId = randomUUID();
    const outsiderId = randomUUID();
    await setup.query('INSERT INTO households (id, name) VALUES ($1, $2), ($3, $4)', [
      householdId, 'Sample installment API household', outsiderId, 'Sample separate installment household',
    ]);
    await setup.query(
      `INSERT INTO household_members (household_id, user_id, role)
       VALUES ($1, $2, 'member'), ($3, $4, 'member')`,
      [householdId, memberId, outsiderId, randomUUID()],
    );
    const accountId = await createVerifiedAssetAccount(householdId);
    const body = {
      householdId, description: 'Sample appliance purchase', totalAmountCents: 100,
      installmentCount: 3, purchaseDate: brazilToday(), firstDueDate: brazilToday(),
      responsibleParty: 'shared', initialStatus: 'planned', accountId,
    };
    const createRequest = () => apiRequest('/api/v1/installment-plans', memberId, {
      method: 'POST', headers: { 'idempotency-key': 'sample-installment-create' }, body: JSON.stringify(body),
    });
    const firstResponse = await createInstallmentPlan(createRequest());
    expect(firstResponse.status).toBe(201);
    const firstPlan = await firstResponse.json() as {
      readonly id: string;
      readonly totalAmountCents: number;
      readonly installmentCount: number;
      readonly installments: readonly { readonly id: string; readonly transactionId: string; readonly installmentNumber: number; readonly amountCents: number; readonly dueDate: string; readonly status: string }[];
    };
    expect(firstPlan).toMatchObject({ totalAmountCents: 100, installmentCount: 3 });
    expect(firstPlan.installments.map(({ installmentNumber, amountCents, status }) => ({ installmentNumber, amountCents, status }))).toEqual([
      { installmentNumber: 1, amountCents: 33, status: 'planned' },
      { installmentNumber: 2, amountCents: 33, status: 'planned' },
      { installmentNumber: 3, amountCents: 34, status: 'planned' },
    ]);
    expect(firstPlan.installments[0]?.dueDate).toBe(brazilToday());
    const retryResponse = await createInstallmentPlan(createRequest());
    expect(retryResponse.status).toBe(201);
    expect(await retryResponse.json()).toMatchObject({ id: firstPlan.id });
    const count = await setup.query<{ readonly count: string }>(
      'SELECT count(*)::text AS count FROM installment_occurrences WHERE household_id = $1 AND plan_id = $2',
      [householdId, firstPlan.id],
    );
    expect(count.rows[0]?.count).toBe('3');

    const listed = await listInstallmentPlans(apiRequest(`/api/v1/installment-plans?householdId=${householdId}`, memberId));
    expect(listed.status).toBe(200);
    expect(await listed.json()).toMatchObject({ items: [{ id: firstPlan.id, installmentCount: 3, status: 'active' }] });
    const detail = await getInstallmentPlan(apiRequest(`/api/v1/installment-plans/${firstPlan.id}?householdId=${householdId}`, memberId), {
      params: Promise.resolve({ id: firstPlan.id }),
    });
    expect(detail.status).toBe(200);
    expect(await detail.json()).toMatchObject({ id: firstPlan.id, installments: firstPlan.installments });
    expect((await getInstallmentPlan(apiRequest(`/api/v1/installment-plans/${firstPlan.id}?householdId=${householdId}`, outsiderId), {
      params: Promise.resolve({ id: firstPlan.id }),
    })).status).toBe(404);

    const secondOccurrence = firstPlan.installments[1];
    if (secondOccurrence === undefined) throw new Error('Expected the second installment');
    const adjusted = await updateInstallmentOccurrence(apiRequest(
      `/api/v1/installment-plans/${firstPlan.id}/installments/${secondOccurrence.id}?householdId=${householdId}`,
      memberId,
        { method: 'PATCH', headers: { 'idempotency-key': 'sample-installment-adjust' },
        body: JSON.stringify({ dueDate: '2030-02-27', competence: '2030-03', amountCents: 40, editScope: 'series' }) },
    ), { params: Promise.resolve({ id: firstPlan.id, occurrenceId: secondOccurrence.id }) });
    expect(adjusted.status).toBe(200);
    expect(await adjusted.json()).toMatchObject({
      id: secondOccurrence.id, dueDate: '2030-02-27', competence: '2030-03',
      amountCents: 40, status: 'planned', individuallyEdited: true,
    });
    const adjustedDetail = await getInstallmentPlan(apiRequest(`/api/v1/installment-plans/${firstPlan.id}?householdId=${householdId}`, memberId), {
      params: Promise.resolve({ id: firstPlan.id }),
    });
    expect(await adjustedDetail.json()).toMatchObject({
      totalAmountCents: 100,
      installmentCount: 3,
      installments: [
        {},
        { id: secondOccurrence.id, dueDate: '2030-02-27', accountingPeriod: '2030-03', amountCents: 40, individuallyEdited: true },
        { dueDate: '2030-03-27', accountingPeriod: '2030-03', amountCents: 27 },
      ],
    });

    const totalAdjusted = await updateInstallmentPlan(apiRequest(`/api/v1/installment-plans/${firstPlan.id}?householdId=${householdId}`, memberId, {
      method: 'PATCH', headers: { 'idempotency-key': 'sample-installment-total-adjust' },
      body: JSON.stringify({ totalAmountCents: 120 }),
    }), { params: Promise.resolve({ id: firstPlan.id }) });
    expect(totalAdjusted.status).toBe(200);
    expect(await totalAdjusted.json()).toMatchObject({ id: firstPlan.id, totalAmountCents: 120, installmentCount: 3 });
    const rebalancedDetail = await getInstallmentPlan(apiRequest(`/api/v1/installment-plans/${firstPlan.id}?householdId=${householdId}`, memberId), {
      params: Promise.resolve({ id: firstPlan.id }),
    });
    expect(await rebalancedDetail.json()).toMatchObject({
      totalAmountCents: 120,
      installments: [
        { amountCents: 40 },
        { amountCents: 40 },
        { amountCents: 40 },
      ],
    });
    const currentMonthTransactions = await listTransactions(apiRequest(
      `/api/v1/transactions?householdId=${householdId}&competence=${brazilToday().slice(0, 7)}`,
      memberId,
    ));
    expect(await currentMonthTransactions.json()).toEqual(expect.arrayContaining([
      expect.objectContaining({ description: 'Sample appliance purchase (1/3)', amountCents: 40 }),
    ]));

    const firstOccurrence = firstPlan.installments[0];
    if (firstOccurrence === undefined) throw new Error('Expected the first installment');
    expect((await confirmTransaction(apiRequest(`/api/v1/transactions/${firstOccurrence.transactionId}/confirm?householdId=${householdId}`, memberId, {
      method: 'POST', headers: { 'idempotency-key': 'sample-installment-confirm' },
    }), { params: Promise.resolve({ id: firstOccurrence.transactionId }) })).status).toBe(200);
    expect((await settleTransaction(apiRequest(`/api/v1/transactions/${firstOccurrence.transactionId}/settle?householdId=${householdId}`, memberId, {
      method: 'POST', headers: { 'idempotency-key': 'sample-installment-settle' },
      body: JSON.stringify({ settledAt: `${brazilToday()}T12:00:00.000Z` }),
    }), { params: Promise.resolve({ id: firstOccurrence.transactionId }) })).status).toBe(200);

    const cancelled = await cancelInstallmentPlan(apiRequest(`/api/v1/installment-plans/${firstPlan.id}/cancel?householdId=${householdId}`, memberId, {
      method: 'POST', headers: { 'idempotency-key': 'sample-installment-cancel' },
    }), { params: Promise.resolve({ id: firstPlan.id }) });
    expect(cancelled.status).toBe(200);
    expect(await cancelled.json()).toMatchObject({ id: firstPlan.id, status: 'cancelled', totalAmountCents: 120, installmentCount: 3 });
    const cancelledDetail = await getInstallmentPlan(apiRequest(`/api/v1/installment-plans/${firstPlan.id}?householdId=${householdId}`, memberId), {
      params: Promise.resolve({ id: firstPlan.id }),
    });
    const afterCancel = await cancelledDetail.json() as typeof firstPlan & { readonly status: string; readonly activeAmountCents: number };
    expect(afterCancel.status).toBe('cancelled');
    expect(afterCancel.activeAmountCents).toBe(40);
    expect(afterCancel.installments.map(({ installmentNumber }) => installmentNumber)).toEqual([1, 2, 3]);
    expect(afterCancel.installments.map(({ installmentNumber, status }) => ({ installmentNumber, status }))).toEqual([
      { installmentNumber: 1, status: 'paid' },
      { installmentNumber: 2, status: 'cancelled' },
      { installmentNumber: 3, status: 'cancelled' },
    ]);
    const auditResponse = await getInstallmentPlanAudit(apiRequest(`/api/v1/installment-plans/${firstPlan.id}/audit?householdId=${householdId}&limit=20`, memberId), {
      params: Promise.resolve({ id: firstPlan.id }),
    });
    expect(auditResponse.status).toBe(200);
    const audit = await auditResponse.json() as { readonly items: readonly { readonly entityType: string; readonly installmentNumber: number | null; readonly action: string }[] };
    expect(audit.items).toEqual(expect.arrayContaining([
      expect.objectContaining({ entityType: 'installment_plans', installmentNumber: null, action: 'INSERT' }),
      expect.objectContaining({ entityType: 'transactions', installmentNumber: 1, action: 'UPDATE' }),
      expect.objectContaining({ entityType: 'installment_occurrences', installmentNumber: 2, action: 'UPDATE' }),
    ]));
    expect((await getInstallmentPlanAudit(apiRequest(`/api/v1/installment-plans/${firstPlan.id}/audit?householdId=${householdId}&limit=21`, memberId), {
      params: Promise.resolve({ id: firstPlan.id }),
    })).status).toBe(400);

    const removed = await deleteInstallmentPlan(apiRequest(`/api/v1/installment-plans/${firstPlan.id}?householdId=${householdId}`, memberId, {
      method: 'DELETE', headers: { 'idempotency-key': 'sample-installment-permanent-delete' },
    }), { params: Promise.resolve({ id: firstPlan.id }) });
    expect(removed.status).toBe(204);
    expect((await getInstallmentPlan(apiRequest(`/api/v1/installment-plans/${firstPlan.id}?householdId=${householdId}`, memberId), {
      params: Promise.resolve({ id: firstPlan.id }),
    })).status).toBe(404);
    const remainingRows = await setup.query<{ readonly count: string }>(
      `SELECT count(*)::text AS count FROM transactions
       WHERE household_id = $1 AND id = ANY($2::uuid[])`,
      [householdId, firstPlan.installments.map(({ transactionId }) => transactionId)],
    );
    expect(remainingRows.rows[0]?.count).toBe('0');
    const remainingPostings = await setup.query<{ readonly count: string }>(
      `SELECT count(*)::text AS count FROM account_postings
       WHERE household_id = $1 AND source_type = 'transaction' AND source_id = ANY($2::uuid[])`,
      [householdId, firstPlan.installments.map(({ transactionId }) => transactionId)],
    );
    expect(remainingPostings.rows[0]?.count).toBe('0');
    const remainingAudit = await setup.query<{ readonly count: string }>(
      `SELECT count(*)::text AS count FROM audit_events
       WHERE household_id = $1 AND entity_id = ANY($2::uuid[])`,
      [householdId, [firstPlan.id, ...firstPlan.installments.map(({ id, transactionId }) => [id, transactionId]).flat()]],
    );
    expect(remainingAudit.rows[0]?.count).toBe('0');
  });
});

describe('Food budget API', () => {
  it('lets members view budget and alerts while restricting limit changes to administrators', async () => {
    const householdId = randomUUID();
    const administratorId = randomUUID();
    const memberId = randomUUID();
    await setup.query('INSERT INTO households (id, name) VALUES ($1, $2)', [householdId, 'Sample Food budget household']);
    await setup.query(
      "INSERT INTO household_members (household_id, user_id, role) VALUES ($1, $2, 'administrator'), ($1, $3, 'member')",
      [householdId, administratorId, memberId],
    );

    const saved = await saveFoodBudget(apiRequest('/api/v1/food-budget', administratorId, {
      method: 'PUT',
      body: JSON.stringify({ householdId, competence: '2026-09', limitCents: 10_000 }),
    }));
    expect(saved.status).toBe(200);
    expect(await saved.json()).toMatchObject({ canEdit: true, limitCents: 10_000 });

    const category = await setup.query<{ readonly id: string }>(
      "INSERT INTO categories (household_id, name, type) VALUES ($1, 'Food', 'expense') RETURNING id",
      [householdId],
    );
    const accountId = await createVerifiedAssetAccount(householdId);
    await setup.query(
      `INSERT INTO transactions
        (household_id, type, description, amount_cents, accounting_period, due_date, settled_at, status, responsible_party, category_id, account_id)
       VALUES ($1, 'expense', 'Sample groceries', 8000, DATE '2026-09-01', DATE '2026-09-10',
        TIMESTAMPTZ '2026-09-10T12:00:00Z', 'paid', 'shared', $2, $3)`,
      [householdId, category.rows[0]?.id, accountId],
    );

    const memberView = await getFoodBudget(apiRequest(
      `/api/v1/food-budget?householdId=${householdId}&competence=2026-09`, memberId,
    ));
    expect(memberView.status).toBe(200);
    expect(await memberView.json()).toMatchObject({
      competence: '2026-09', canEdit: false, limitCents: 10_000, consumedCents: 8_000,
      availableCents: 2_000, alerts: [{ thresholdPercent: 80, consumedCents: 8_000 }],
    });

    const memberEdit = await saveFoodBudget(apiRequest('/api/v1/food-budget', memberId, {
      method: 'PUT',
      body: JSON.stringify({ householdId, competence: '2026-09', limitCents: 12_000 }),
    }));
    expect(memberEdit.status).toBe(403);
  });

  it('sums recurring food benefit sources into the monthly available budget', async () => {
    const householdId = randomUUID();
    const administratorId = randomUUID();
    await setup.query('INSERT INTO households (id, name) VALUES ($1, $2)', [householdId, 'Multiple Food sources household']);
    await setup.query(
      "INSERT INTO household_members (household_id, user_id, role) VALUES ($1, $2, 'administrator')",
      [householdId, administratorId],
    );

    const first = await createFoodBudgetSource(apiRequest('/api/v1/food-budget/sources', administratorId, {
      method: 'POST',
      body: JSON.stringify({ householdId, competence: '2026-09', name: 'VR Lucas', limitCents: 30_000 }),
    }));
    expect(first.status).toBe(201);
    const second = await createFoodBudgetSource(apiRequest('/api/v1/food-budget/sources', administratorId, {
      method: 'POST',
      body: JSON.stringify({ householdId, competence: '2026-09', name: 'VA Amanda', limitCents: 20_000 }),
    }));
    expect(second.status).toBe(201);
    expect(await second.json()).toMatchObject({
      competence: '2026-09', limitCents: 50_000, consumedCents: 0, availableCents: 50_000,
      sources: [
        { name: 'VR Lucas', limitCents: 30_000, startCompetence: '2026-09' },
        { name: 'VA Amanda', limitCents: 20_000, startCompetence: '2026-09' },
      ],
    });

    const nextMonth = await getFoodBudget(apiRequest(
      `/api/v1/food-budget?householdId=${householdId}&competence=2026-10`, administratorId,
    ));
    expect(await nextMonth.json()).toMatchObject({ limitCents: 50_000, availableCents: 50_000 });

    const previousMonth = await getFoodBudget(apiRequest(
      `/api/v1/food-budget?householdId=${householdId}&competence=2026-08`, administratorId,
    ));
    expect(await previousMonth.json()).toMatchObject({ limitCents: null, sources: [] });
  });

  it('edits and removes benefits from the selected month onward while retaining prior months and audit history', async () => {
    const householdId = randomUUID();
    const administratorId = randomUUID();
    await setup.query('INSERT INTO households (id, name) VALUES ($1, $2)', [householdId, 'Historical Food source household']);
    await setup.query("INSERT INTO household_members (household_id, user_id, role) VALUES ($1, $2, 'administrator')", [householdId, administratorId]);
    const created = await createFoodBudgetSource(apiRequest('/api/v1/food-budget/sources', administratorId, {
      method: 'POST', body: JSON.stringify({ householdId, competence: '2026-09', name: 'VR Lucas', limitCents: 30_000 }),
    }));
    const createdBody = await created.json() as { readonly sources: readonly { readonly id: string }[] };
    const sourceId = createdBody.sources[0]!.id;

    const edited = await updateFoodBudgetSource(apiRequest(`/api/v1/food-budget/sources/${sourceId}`, administratorId, {
      method: 'PATCH', body: JSON.stringify({ householdId, competence: '2026-10', name: 'VR atualizado', limitCents: 35_000, responsibleParty: 'she' }),
    }), { params: Promise.resolve({ id: sourceId }) });
    expect(edited.status).toBe(200);
    const editedBody = await edited.json() as { readonly sources: readonly { readonly id: string; readonly name: string; readonly limitCents: number; readonly startCompetence: string; readonly responsibleParty: string }[] };
    expect(editedBody).toMatchObject({ limitCents: 35_000, sources: [{ name: 'VR atualizado', limitCents: 35_000, startCompetence: '2026-10', responsibleParty: 'she' }] });
    const currentVersionId = editedBody.sources[0]!.id;

    const september = await getFoodBudget(apiRequest(`/api/v1/food-budget?householdId=${householdId}&competence=2026-09`, administratorId));
    expect(await september.json()).toMatchObject({ limitCents: 30_000, sources: [{ name: 'VR Lucas', limitCents: 30_000 }] });

    const removed = await deleteFoodBudgetSource(apiRequest(`/api/v1/food-budget/sources/${currentVersionId}`, administratorId, {
      method: 'DELETE', body: JSON.stringify({ householdId, competence: '2026-10' }),
    }), { params: Promise.resolve({ id: currentVersionId }) });
    expect(removed.status).toBe(200);
    expect(await removed.json()).toMatchObject({ limitCents: 0, sources: [] });
    const october = await setup.query<{ readonly end_competence: string; readonly deleted_at: Date | null }>(
      'SELECT end_competence::text, deleted_at FROM food_budget_sources WHERE household_id = $1 AND id = $2', [householdId, sourceId],
    );
    expect(october.rows[0]?.end_competence).toBe('2026-09-01');
    expect(october.rows[0]?.deleted_at).toBeNull();
    const audit = await setup.query<{ readonly count: string }>(
      "SELECT count(*)::text AS count FROM audit_events WHERE household_id = $1 AND entity_type = 'food_budget_sources'",
      [householdId],
    );
    expect(Number(audit.rows[0]?.count)).toBeGreaterThanOrEqual(3);
  });

  it('supports a one-month amount override while general edits preserve earlier months and overrides', async () => {
    const householdId = randomUUID();
    const administratorId = randomUUID();
    const memberId = randomUUID();
    await setup.query('INSERT INTO households (id, name) VALUES ($1, $2)', [householdId, 'Food forecast household']);
    await setup.query(
      "INSERT INTO household_members (household_id, user_id, role) VALUES ($1, $2, 'administrator'), ($1, $3, 'member')",
      [householdId, administratorId, memberId],
    );
    const created = await createFoodBudgetSource(apiRequest('/api/v1/food-budget/sources', administratorId, {
      method: 'POST', body: JSON.stringify({ householdId, competence: '2026-09', name: 'VR Lucas', limitCents: 30_000 }),
    }));
    const createdBody = await created.json() as { readonly sources: readonly { readonly id: string }[] };
    const sourceId = createdBody.sources[0]!.id;

    const octoberOverride = await saveFoodBudgetSourceMonthlyAmount(apiRequest(
      `/api/v1/food-budget/sources/${sourceId}/monthly-amount`, administratorId,
      { method: 'PUT', body: JSON.stringify({ householdId, competence: '2026-10', limitCents: 42_500 }) },
    ), { params: Promise.resolve({ id: sourceId }) });
    expect(octoberOverride.status).toBe(200);
    expect(await octoberOverride.json()).toMatchObject({
      competence: '2026-10', limitCents: 42_500,
      sources: [{ id: sourceId, limitCents: 42_500, standardLimitCents: 30_000, monthlyOverrides: [{ competence: '2026-10', limitCents: 42_500 }] }],
    });

    const novemberBeforeGeneralEdit = await getFoodBudget(apiRequest(
      `/api/v1/food-budget?householdId=${householdId}&competence=2026-11`, administratorId,
    ));
    expect(await novemberBeforeGeneralEdit.json()).toMatchObject({ limitCents: 30_000 });

    const generalEdit = await updateFoodBudgetSource(apiRequest(`/api/v1/food-budget/sources/${sourceId}`, administratorId, {
      method: 'PATCH', body: JSON.stringify({ householdId, competence: '2026-10', name: 'VR Lucas', limitCents: 35_000, responsibleParty: 'shared' }),
    }), { params: Promise.resolve({ id: sourceId }) });
    expect(generalEdit.status).toBe(200);
    expect(await generalEdit.json()).toMatchObject({ limitCents: 42_500, sources: [{ limitCents: 42_500, standardLimitCents: 35_000 }] });

    const novemberAfterGeneralEdit = await getFoodBudget(apiRequest(
      `/api/v1/food-budget?householdId=${householdId}&competence=2026-11`, administratorId,
    ));
    expect(await novemberAfterGeneralEdit.json()).toMatchObject({ limitCents: 35_000 });
    const september = await getFoodBudget(apiRequest(
      `/api/v1/food-budget?householdId=${householdId}&competence=2026-09`, administratorId,
    ));
    expect(await september.json()).toMatchObject({ limitCents: 30_000 });

    const memberEdit = await saveFoodBudgetSourceMonthlyAmount(apiRequest(
      `/api/v1/food-budget/sources/${sourceId}/monthly-amount`, memberId,
      { method: 'PUT', body: JSON.stringify({ householdId, competence: '2026-10', limitCents: 10_000 }) },
    ), { params: Promise.resolve({ id: sourceId }) });
    expect(memberEdit.status).toBe(403);
    const monthlyAudit = await setup.query<{ readonly count: string }>(
      "SELECT count(*)::text AS count FROM audit_events WHERE household_id = $1 AND entity_type = 'food_budget_source_monthly_amounts'",
      [householdId],
    );
    expect(Number(monthlyAudit.rows[0]?.count)).toBeGreaterThanOrEqual(2);
  });
});

describe('planned transaction confirmation API', () => {
  it('manually promotes a planned recurrence and prevents automatic status overwrite', async () => {
    const householdId = randomUUID();
    const memberId = randomUUID();
    await setup.query('INSERT INTO households (id, name) VALUES ($1, $2)', [householdId, 'Sample confirmation household']);
    await setup.query(
      "INSERT INTO household_members (household_id, user_id, role) VALUES ($1, $2, 'member')",
      [householdId, memberId],
    );
    const upcomingResult = await setup.query<{ readonly due_date: Date }>(
      'SELECT (current_date + 10)::date AS due_date',
    );
    const dueDate = upcomingResult.rows[0]?.due_date.toISOString().slice(0, 10);
    if (dueDate === undefined) throw new Error('Expected an upcoming recurrence date');
    const rule = await setup.query<{ readonly id: string }>(
      `INSERT INTO recurrence_rules
        (household_id, description, transaction_type, amount_cents, responsible_party,
         interval_unit, interval_count, start_date)
       VALUES ($1, 'Sample confirmed expense', 'expense', 5000, 'shared', 'month', 1, $2::date)
       RETURNING id`,
      [householdId, dueDate],
    );
    const transaction = await createTransaction(apiRequest('/api/v1/transactions', memberId, {
      method: 'POST',
      headers: { 'idempotency-key': 'confirm-sample-planned' },
      body: JSON.stringify({
        householdId,
        description: 'Sample planned occurrence',
        type: 'expense',
        amountCents: 5000,
        competence: dueDate.slice(0, 7),
        dueDate,
        status: 'planned',
        responsibleParty: 'shared',
      }),
    }));
    const planned = await transaction.json() as { readonly id: string };
    await setup.query(
      `INSERT INTO recurrence_occurrences (household_id, rule_id, occurrence_date, transaction_id)
       VALUES ($1, $2, $3::date, $4)`,
      [householdId, rule.rows[0]?.id, dueDate, planned.id],
    );

    const request = () => apiRequest(`/api/v1/transactions/${planned.id}/confirm?householdId=${householdId}`, memberId, {
      method: 'POST', headers: { 'idempotency-key': 'confirm-sample-occurrence' },
    });
    const directSettlement = await settleTransaction(apiRequest(
      `/api/v1/transactions/${planned.id}/settle?householdId=${householdId}`,
      memberId,
      { method: 'POST', body: JSON.stringify({ settledAt: `${brazilToday()}T12:00:00.000Z` }) },
    ), { params: Promise.resolve({ id: planned.id }) });
    expect(directSettlement.status).toBe(409);

    const confirmed = await confirmTransaction(request(), { params: Promise.resolve({ id: planned.id }) });
    expect(confirmed.status).toBe(200);
    expect(await confirmed.json()).toMatchObject({ status: 'pending', settledAt: null, paymentMethod: null });

    const repeated = await confirmTransaction(request(), { params: Promise.resolve({ id: planned.id }) });
    expect(repeated.status).toBe(200);
    const occurrence = await setup.query<{ readonly individually_edited_at: string | null }>(
      'SELECT individually_edited_at FROM recurrence_occurrences WHERE transaction_id = $1',
      [planned.id],
    );
    expect(occurrence.rows[0]?.individually_edited_at).not.toBeNull();

    const conflict = await confirmTransaction(apiRequest(
      `/api/v1/transactions/${planned.id}/confirm?householdId=${householdId}`,
      memberId,
      { method: 'POST', headers: { 'idempotency-key': 'confirm-sample-again' } },
    ), { params: Promise.resolve({ id: planned.id }) });
    expect(conflict.status).toBe(409);
  });
});

describe('recurrence rule API', () => {
  it('allows generated transactions to change only their amount and blocks dashboard removal', async () => {
    const householdId = randomUUID();
    const memberId = randomUUID();
    await setup.query('INSERT INTO households (id, name) VALUES ($1, $2)', [householdId, 'Generated transaction restrictions']);
    await setup.query("INSERT INTO household_members (household_id, user_id, role) VALUES ($1, $2, 'member')", [householdId, memberId]);

    const recurrence = await setup.query<{ readonly id: string }>(
      `INSERT INTO recurrence_rules (household_id, description, transaction_type, amount_cents, responsible_party,
          interval_unit, interval_count, start_date, due_day)
       VALUES ($1, 'Generated utility', 'expense', 10000, 'shared', 'month', 1, current_date, extract(day from current_date)::integer)
       RETURNING id`, [householdId]);
    const recurrenceTransaction = await setup.query<{ readonly id: string }>(
      `INSERT INTO transactions (household_id, type, description, amount_cents, accounting_period, due_date, status, responsible_party)
       VALUES ($1, 'expense', 'Generated utility', 10000, date_trunc('month', current_date)::date, current_date, 'pending', 'shared')
       RETURNING id`, [householdId]);
    await setup.query(
      `INSERT INTO recurrence_occurrences (household_id, rule_id, occurrence_date, transaction_id)
       VALUES ($1, $2, current_date, $3)`, [householdId, recurrence.rows[0]?.id, recurrenceTransaction.rows[0]?.id]);

    const installmentPlan = await setup.query<{ readonly id: string }>(
      `INSERT INTO installment_plans (household_id, description, total_amount_cents, installment_count, purchase_date, first_due_date, responsible_party)
       VALUES ($1, 'Generated course', 20000, 2, current_date, current_date, 'shared') RETURNING id`, [householdId]);
    const installmentTransaction = await setup.query<{ readonly id: string }>(
      `INSERT INTO transactions (household_id, type, description, amount_cents, accounting_period, due_date, status, responsible_party)
       VALUES ($1, 'expense', 'Generated course (1/2)', 10000, date_trunc('month', current_date)::date, current_date, 'pending', 'shared')
       RETURNING id`, [householdId]);
    await setup.query(
      `INSERT INTO installment_occurrences (household_id, plan_id, installment_number, transaction_id)
       VALUES ($1, $2, 1, $3)`, [householdId, installmentPlan.rows[0]?.id, installmentTransaction.rows[0]?.id]);

    for (const [source, id] of [['recurrence', recurrenceTransaction.rows[0]!.id], ['installment', installmentTransaction.rows[0]!.id]] as const) {
      const edited = await updateTransaction(apiRequest(`/api/v1/transactions/${id}?householdId=${householdId}`, memberId, {
        method: 'PATCH', headers: { 'idempotency-key': `edit-generated-${source}` }, body: JSON.stringify({ amountCents: 12345 }),
      }), { params: Promise.resolve({ id }) });
      expect(edited.status).toBe(200);
      expect(await edited.json()).toMatchObject({ amountCents: 12345, source });

      const forbiddenDescriptionEdit = await updateTransaction(apiRequest(`/api/v1/transactions/${id}?householdId=${householdId}`, memberId, {
        method: 'PATCH', headers: { 'idempotency-key': `description-generated-${source}` }, body: JSON.stringify({ description: 'Changed elsewhere' }),
      }), { params: Promise.resolve({ id }) });
      expect(forbiddenDescriptionEdit.status).toBe(409);
      const forbiddenDelete = await deleteTransaction(apiRequest(`/api/v1/transactions/${id}?householdId=${householdId}`, memberId, {
        method: 'DELETE', headers: { 'idempotency-key': `delete-generated-${source}` },
      }), { params: Promise.resolve({ id }) });
      expect(forbiddenDelete.status).toBe(409);
      const forbiddenCancel = await cancelTransaction(apiRequest(`/api/v1/transactions/${id}/cancel?householdId=${householdId}`, memberId, {
        method: 'POST', headers: { 'idempotency-key': `cancel-generated-${source}` },
      }), { params: Promise.resolve({ id }) });
      expect(forbiddenCancel.status).toBe(409);
    }

    const accountId = await createVerifiedAssetAccount(householdId);
    for (const [source, id] of [['recurrence', recurrenceTransaction.rows[0]!.id], ['installment', installmentTransaction.rows[0]!.id]] as const) {
      const paid = await settleTransaction(apiRequest(`/api/v1/transactions/${id}/settle?householdId=${householdId}`, memberId, {
        method: 'POST', headers: { 'idempotency-key': `settle-generated-${source}` },
        body: JSON.stringify({ settledAt: new Date().toISOString(), accountId }),
      }), { params: Promise.resolve({ id }) });
      expect(paid.status).toBe(200);
      const reopened = await undoTransactionSettlement(apiRequest(`/api/v1/transactions/${id}/unsettle?householdId=${householdId}`, memberId, {
        method: 'POST', headers: { 'idempotency-key': `unsettle-generated-${source}` },
      }), { params: Promise.resolve({ id }) });
      expect(reopened.status).toBe(200);
      expect(await reopened.json()).toMatchObject({ id, status: 'pending', settledAt: null, source });
    }

    const listed = await listTransactions(apiRequest(`/api/v1/transactions?householdId=${householdId}`, memberId));
    const listedRows = await listed.json() as readonly { readonly id: string; readonly source: string }[];
    expect(listedRows.find(({ id }) => id === installmentTransaction.rows[0]?.id)?.source).toBe('installment');
    expect(listedRows.find(({ id }) => id === recurrenceTransaction.rows[0]?.id)?.source).toBe('recurrence');
  });

  it('creates, lists, and pauses rules within the active household', async () => {
    const householdId = randomUUID();
    const memberId = randomUUID();
    const outsiderId = randomUUID();
    await setup.query('INSERT INTO households (id, name) VALUES ($1, $2), ($3, $4)', [
      householdId, 'Sample recurrence household', outsiderId, 'Sample separate recurrence household',
    ]);
    await setup.query(
      "INSERT INTO household_members (household_id, user_id, role) VALUES ($1, $2, 'member'), ($3, $4, 'member')",
      [householdId, memberId, outsiderId, randomUUID()],
    );
    const created = await createRecurrence(apiRequest('/api/v1/recurrences', memberId, {
      method: 'POST',
      headers: { 'idempotency-key': 'sample-recurrence-create' },
      body: JSON.stringify({
        householdId, description: 'Sample monthly utility', transactionType: 'expense',
        amountCents: 12_345, responsibleParty: 'shared', intervalUnit: 'month',
        intervalCount: 1, dueDay: 31, endDate: null,
      }),
    }));
    expect(created.status).toBe(201);
    const createdRule = await created.json() as { readonly id: string; readonly dueDay: number; readonly startDate: string };
    expect(createdRule.dueDay).toBe(31);
    expect(Number(createdRule.startDate.slice(-2))).toBeLessThanOrEqual(31);
    const rule = createdRule;
    const listed = await listRecurrences(apiRequest(`/api/v1/recurrences?householdId=${householdId}`, memberId));
    expect(await listed.json()).toMatchObject([{ id: rule.id, intervalUnit: 'month', status: 'active' }]);
    expect((await listRecurrences(apiRequest(`/api/v1/recurrences?householdId=${householdId}`, outsiderId))).status).toBe(404);

    const paused = await updateRecurrence(apiRequest(`/api/v1/recurrences/${rule.id}?householdId=${householdId}`, memberId, {
      method: 'PATCH', body: JSON.stringify({ status: 'paused' }),
    }), { params: Promise.resolve({ id: rule.id }) });
    expect(await paused.json()).toMatchObject({ id: rule.id, status: 'paused' });
  });

  it('keeps overdue planned and pending occurrences available for editing', async () => {
    const householdId = randomUUID();
    const memberId = randomUUID();
    await setup.query('INSERT INTO households (id, name) VALUES ($1, $2)', [householdId, 'Sample overdue recurrence household']);
    await setup.query("INSERT INTO household_members (household_id, user_id, role) VALUES ($1, $2, 'member')", [householdId, memberId]);
    const rule = await setup.query<{ readonly id: string }>(
      `INSERT INTO recurrence_rules (household_id, description, transaction_type, amount_cents, responsible_party,
          interval_unit, interval_count, start_date, due_day)
       VALUES ($1, 'Sample overdue water', 'expense', 10616, 'shared', 'month', 1, current_date - 2, 5)
       RETURNING id`, [householdId]);
    const ids = await setup.query<{ readonly id: string }>(
      `WITH rows AS (
         INSERT INTO transactions (household_id, type, description, amount_cents, accounting_period, due_date, settled_at, status, responsible_party)
         VALUES ($1, 'expense', 'Overdue pending bill', 10616, date_trunc('month', current_date)::date, current_date - 2, NULL, 'pending', 'shared'),
                ($1, 'expense', 'Overdue planned bill', 10616, date_trunc('month', current_date)::date, current_date - 3, NULL, 'planned', 'shared')
         RETURNING id, due_date
       )
       INSERT INTO recurrence_occurrences (household_id, rule_id, occurrence_date, transaction_id)
       SELECT $1, $2, rows.due_date, rows.id FROM rows RETURNING id`, [householdId, rule.rows[0]?.id]);

    const listed = await listRecurrences(apiRequest(`/api/v1/recurrences?householdId=${householdId}`, memberId));
    expect(listed.status).toBe(200);
    const body = await listed.json() as readonly { readonly editableOccurrences: readonly { readonly id: string; readonly status: string }[] }[];
    expect(body[0]?.editableOccurrences.map((item) => item.status).sort()).toEqual(['pending', 'planned']);
    expect(ids.rows).toHaveLength(2);
  });

  it('lists complete occurrence history with statuses, individual edits, and cancellation audit metadata', async () => {
    const householdId = randomUUID();
    const memberId = randomUUID();
    const outsiderHouseholdId = randomUUID();
    const outsiderId = randomUUID();
    await setup.query('INSERT INTO households (id, name) VALUES ($1, $2), ($3, $4)', [
      householdId, 'Sample recurrence history household', outsiderHouseholdId, 'Sample isolated history household',
    ]);
    await setup.query("INSERT INTO household_members (household_id, user_id, role) VALUES ($1, $2, 'member'), ($3, $4, 'member')", [
      householdId, memberId, outsiderHouseholdId, outsiderId,
    ]);
    const accountId = await createVerifiedAssetAccount(householdId);
    const dates = await setup.query<{ readonly first: Date; readonly second: Date; readonly third: Date;
      readonly fourth: Date; readonly fifth: Date }>(
      `SELECT current_date + 10 AS first, current_date + 20 AS second, current_date + 30 AS third,
        current_date + 40 AS fourth, current_date + 50 AS fifth`,
    );
    const schedule = dates.rows[0];
    if (schedule === undefined) throw new Error('Expected local history dates');
    const date = (value: Date) => value.toISOString().slice(0, 10);
    const created = await createRecurrence(apiRequest('/api/v1/recurrences', memberId, {
      method: 'POST', headers: { 'idempotency-key': 'sample-recurrence-history-create' },
      body: JSON.stringify({ householdId, description: 'Sample complete history', transactionType: 'expense',
        amountCents: 9000, responsibleParty: 'shared', intervalUnit: 'month', intervalCount: 1,
        startDate: date(schedule.first), endDate: null }),
    }));
    const rule = await created.json() as { readonly id: string };
    const fixture = [
      { key: 'planned', dueDate: schedule.first, status: 'planned', edited: false, cancelled: false },
      { key: 'pending', dueDate: schedule.second, status: 'pending', edited: true, cancelled: false },
      { key: 'paid', dueDate: schedule.third, status: 'paid', edited: false, cancelled: false },
      { key: 'cancelled', dueDate: schedule.fourth, status: 'cancelled', edited: false, cancelled: true },
      { key: 'soft-deleted', dueDate: schedule.fifth, status: 'planned', edited: false, cancelled: false },
    ] as const;
    const occurrenceIds: Record<string, string> = {};
    for (const entry of fixture) {
      const transaction = await setup.query<{ readonly id: string }>(
        `INSERT INTO transactions
          (household_id, type, description, amount_cents, accounting_period, due_date, settled_at, status, responsible_party, deleted_at, account_id)
         VALUES ($1, 'expense', $2, 9000, date_trunc('month', $3::date)::date, $3::date,
           CASE WHEN $4 = 'paid' THEN clock_timestamp() ELSE NULL END, $4, 'shared',
           CASE WHEN $5 THEN clock_timestamp() ELSE NULL END, $6) RETURNING id`,
        [householdId, `Sample ${entry.key} history`, date(entry.dueDate), entry.status, entry.key === 'soft-deleted', accountId],
      );
      const transactionId = transaction.rows[0]?.id;
      if (transactionId === undefined) throw new Error(`Expected ${entry.key} transaction`);
      const link = await setup.query<{ readonly id: string }>(
        `INSERT INTO recurrence_occurrences
          (household_id, rule_id, occurrence_date, transaction_id, individually_edited_at,
           cancellation_reason_code, cancelled_by_user_id, cancelled_at, previous_rule_snapshot)
         VALUES ($1, $2, $3::date, $4, CASE WHEN $5 THEN clock_timestamp() ELSE NULL END,
           CASE WHEN $6 THEN 'superseded_by_recurrence_change' ELSE NULL END,
           CASE WHEN $6 THEN $7::uuid ELSE NULL END, CASE WHEN $6 THEN clock_timestamp() ELSE NULL END,
           CASE WHEN $6 THEN '{"intervalUnit":"month","startDate":"2030-01-31"}'::jsonb ELSE NULL END) RETURNING id`,
        [householdId, rule.id, date(entry.dueDate), transactionId, entry.edited, entry.cancelled, memberId],
      );
      const occurrenceId = link.rows[0]?.id;
      if (occurrenceId === undefined) throw new Error(`Expected ${entry.key} occurrence`);
      occurrenceIds[entry.key] = occurrenceId;
    }
    const foreignRule = await setup.query<{ readonly id: string }>(
      `INSERT INTO recurrence_rules
        (household_id, description, transaction_type, amount_cents, responsible_party,
         interval_unit, interval_count, start_date)
       VALUES ($1, 'Sample isolated rule', 'expense', 700, 'shared', 'month', 1, DATE '2040-12-01')
       RETURNING id`,
      [outsiderHouseholdId],
    );
    const foreignTransaction = await setup.query<{ readonly id: string }>(
      `INSERT INTO transactions
        (household_id, type, description, amount_cents, accounting_period, due_date, status, responsible_party)
       VALUES ($1, 'expense', 'Sample isolated transaction', 700, DATE '2040-12-01', DATE '2040-12-01', 'planned', 'shared')
       RETURNING id`,
      [outsiderHouseholdId],
    );
    const foreignOccurrence = await setup.query<{ readonly id: string }>(
      `INSERT INTO recurrence_occurrences (household_id, rule_id, occurrence_date, transaction_id)
       VALUES ($1, $2, DATE '2040-12-01', $3) RETURNING id`,
      [outsiderHouseholdId, foreignRule.rows[0]?.id, foreignTransaction.rows[0]?.id],
    );

    const listed = await listRecurrences(apiRequest(`/api/v1/recurrences?householdId=${householdId}`, memberId));
    expect(listed.status).toBe(200);
    const listedRule = (await listed.json() as readonly {
      readonly id: string;
      readonly editableOccurrences: readonly { readonly id: string }[];
    }[]).find((item) => item.id === rule.id);
    expect(listedRule).not.toHaveProperty('occurrenceHistory');
    expect(listedRule?.editableOccurrences.map((occurrence) => occurrence.id)).toEqual([
      occurrenceIds['planned'], occurrenceIds['pending'],
    ]);

    const pageRequest = (cursor?: { readonly occurrenceDate: string; readonly id: string }) => listRecurrenceOccurrences(
      apiRequest(`/api/v1/recurrences/${rule.id}/occurrences?householdId=${householdId}&limit=2${cursor === undefined ? '' : `&cursorDate=${cursor.occurrenceDate}&cursorId=${cursor.id}`}`, memberId),
      { params: Promise.resolve({ id: rule.id }) },
    );
    const firstPageResponse = await pageRequest();
    expect(firstPageResponse.status).toBe(200);
    const firstPage = await firstPageResponse.json() as {
      readonly nextCursor: { readonly occurrenceDate: string; readonly id: string } | null;
      readonly items: readonly {
        readonly id: string;
        readonly occurrenceDate: string;
        readonly dueDate: string;
        readonly status: string;
        readonly individuallyEdited: boolean;
        readonly individuallyEditedAt: string | null;
        readonly cancelledAt: string | null;
        readonly cancelledByUserId: string | null;
        readonly cancellationReasonCode: string | null;
        readonly previousRuleSnapshot: Record<string, unknown> | null;
        readonly isDeleted: boolean;
        readonly createdAt: string;
        readonly updatedAt: string;
        readonly transactionDescription: string;
      }[];
    };
    expect(firstPage.nextCursor).toMatchObject({ occurrenceDate: expect.any(String), id: occurrenceIds['pending'] });
    expect(firstPage.items.map((occurrence) => occurrence.id)).toEqual([occurrenceIds['planned'], occurrenceIds['pending']]);
    expect(firstPage.items[1]).toMatchObject({
      individuallyEdited: true, transactionDescription: 'Sample pending history',
    });
    expect(firstPage.items[1]?.individuallyEditedAt).toEqual(expect.any(String));
    expect(firstPage.items[1]).not.toHaveProperty('auditTrail');

    const auditRequest = (occurrenceId: string, cursor?: { readonly createdAt: string; readonly id: string }, limit = 1) => listOccurrenceAudit(
      apiRequest(`/api/v1/recurrences/${rule.id}/occurrences/${occurrenceId}/audit?householdId=${householdId}&limit=${limit}${cursor === undefined ? '' : `&cursorCreatedAt=${encodeURIComponent(cursor.createdAt)}&cursorId=${cursor.id}`}`, memberId),
      { params: Promise.resolve({ id: rule.id, occurrenceId }) },
    );
    const firstAuditResponse = await auditRequest(occurrenceIds['pending'] ?? '');
    expect(firstAuditResponse.status).toBe(200);
    const firstAudit = await firstAuditResponse.json() as {
      readonly items: readonly { readonly id: string; readonly entityType: string; readonly action: string; readonly previousState: Record<string, unknown> | null }[];
      readonly nextCursor: { readonly createdAt: string; readonly id: string } | null;
    };
    expect(firstAudit.items).toHaveLength(1);
    expect(firstAudit.nextCursor).toMatchObject({ createdAt: expect.any(String), id: expect.any(String) });
    const secondAuditResponse = await auditRequest(occurrenceIds['pending'] ?? '', firstAudit.nextCursor ?? undefined);
    const secondAudit = await secondAuditResponse.json() as typeof firstAudit;
    expect(secondAudit.items).toHaveLength(1);
    expect(secondAudit.items[0]?.id).not.toBe(firstAudit.items[0]?.id);
    expect(secondAudit.nextCursor).toBeNull();
    expect((await auditRequest(occurrenceIds['pending'] ?? '', {
      createdAt: '2030-01-01T00:00:00.000Z', id: 'not-a-uuid',
    })).status).toBe(400);
    expect((await listOccurrenceAudit(
      apiRequest(`/api/v1/recurrences/${rule.id}/occurrences/${occurrenceIds['pending']}/audit?householdId=${householdId}&cursorCreatedAt=2030-01-01T00%3A00%3A00.000Z`, memberId),
      { params: Promise.resolve({ id: rule.id, occurrenceId: occurrenceIds['pending'] ?? '' }) },
    )).status).toBe(400);
    expect((await listOccurrenceAudit(
      apiRequest(`/api/v1/recurrences/${rule.id}/occurrences/not-a-uuid/audit?householdId=${householdId}`, memberId),
      { params: Promise.resolve({ id: rule.id, occurrenceId: 'not-a-uuid' }) },
    )).status).toBe(400);
    expect((await listOccurrenceAudit(
      apiRequest(`/api/v1/recurrences/${rule.id}/occurrences/${occurrenceIds['pending']}/audit?householdId=${householdId}&limit=21`, memberId),
      { params: Promise.resolve({ id: rule.id, occurrenceId: occurrenceIds['pending'] ?? '' }) },
    )).status).toBe(400);
    const tiedTimestampAuditIds = Array.from({ length: 25 }, () => randomUUID());
    await setup.query(
      `INSERT INTO audit_events (id, household_id, actor_user_id, action, entity_type, entity_id, previous_state, subsequent_state, created_at)
       SELECT event_id, $1, $2, 'UPDATE', 'recurrence_occurrences', $3, NULL, NULL,
         '2040-01-01T00:00:00Z'::timestamptz
       FROM unnest($4::uuid[]) AS event_id`,
      [householdId, memberId, occurrenceIds['pending'], tiedTimestampAuditIds],
    );
    const boundedAuditResponse = await auditRequest(occurrenceIds['pending'] ?? '', {
      createdAt: '2040-01-01T00:00:00.000Z', id: '00000000-0000-0000-0000-000000000000',
    }, 20);
    const boundedAudit = await boundedAuditResponse.json() as {
      readonly items: readonly { readonly id: string }[];
      readonly nextCursor: { readonly createdAt: string; readonly id: string } | null;
    };
    expect(boundedAudit.items).toHaveLength(20);
    expect(boundedAudit.nextCursor).not.toBeNull();
    const boundedAuditContinuation = await auditRequest(occurrenceIds['pending'] ?? '', boundedAudit.nextCursor ?? undefined, 20);
    const remainderAudit = await boundedAuditContinuation.json() as typeof boundedAudit;
    expect(remainderAudit.items.length).toBeGreaterThan(0);
    expect(remainderAudit.nextCursor).toBeNull();
    const pagedTiedTimestampIds = [...boundedAudit.items, ...remainderAudit.items].map((event) => event.id);
    expect(pagedTiedTimestampIds).toHaveLength(tiedTimestampAuditIds.length);
    expect(new Set(pagedTiedTimestampIds).size).toBe(tiedTimestampAuditIds.length);
    expect(pagedTiedTimestampIds.toSorted()).toEqual(tiedTimestampAuditIds.toSorted());
    const secondPageResponse = await pageRequest(firstPage.nextCursor ?? undefined);
    const secondPage = await secondPageResponse.json() as typeof firstPage;
    expect(secondPage.nextCursor).toMatchObject({ occurrenceDate: expect.any(String), id: occurrenceIds['cancelled'] });
    expect(secondPage.items.map((occurrence) => occurrence.id)).toEqual([occurrenceIds['paid'], occurrenceIds['cancelled']]);
    expect(secondPage.items[1]).toMatchObject({
      individuallyEdited: false,
      cancellationReasonCode: 'superseded_by_recurrence_change',
      cancelledByUserId: memberId,
      previousRuleSnapshot: { intervalUnit: 'month', startDate: '2030-01-31' },
      transactionDescription: 'Sample cancelled history',
    });
    expect(secondPage.items[1]?.cancelledAt).toEqual(expect.any(String));
    expect(secondPage.items[1]?.createdAt).toEqual(expect.any(String));
    expect(secondPage.items[1]?.updatedAt).toEqual(expect.any(String));
    const finalPageResponse = await pageRequest(secondPage.nextCursor ?? undefined);
    const finalPage = await finalPageResponse.json() as typeof firstPage;
    expect(finalPage.nextCursor).toBeNull();
    expect(finalPage.items).toHaveLength(1);
    expect(finalPage.items[0]).toMatchObject({ id: occurrenceIds['soft-deleted'], isDeleted: true, status: 'planned' });
    expect((await listRecurrenceOccurrences(
      apiRequest(`/api/v1/recurrences/${rule.id}/occurrences?householdId=${householdId}&limit=21`, memberId),
      { params: Promise.resolve({ id: rule.id }) },
    )).status).toBe(400);
    expect((await listRecurrenceOccurrences(
      apiRequest(`/api/v1/recurrences/${rule.id}/occurrences?householdId=${householdId}&offset=-1`, memberId),
      { params: Promise.resolve({ id: rule.id }) },
    )).status).toBe(400);
    expect((await listRecurrenceOccurrences(
      apiRequest(`/api/v1/recurrences/${rule.id}/occurrences?householdId=${householdId}&offset=1.5`, memberId),
      { params: Promise.resolve({ id: rule.id }) },
    )).status).toBe(400);
    expect((await listRecurrenceOccurrences(
      apiRequest(`/api/v1/recurrences/${randomUUID()}/occurrences?householdId=${householdId}`, memberId),
      { params: Promise.resolve({ id: randomUUID() }) },
    )).status).toBe(404);
    expect((await listRecurrenceOccurrences(
      apiRequest(`/api/v1/recurrences/not-a-uuid/occurrences?householdId=${householdId}`, memberId),
      { params: Promise.resolve({ id: 'not-a-uuid' }) },
    )).status).toBe(400);
    expect((await listRecurrenceOccurrences(
      apiRequest(`/api/v1/recurrences/${rule.id}/occurrences?householdId=not-a-uuid`, memberId),
      { params: Promise.resolve({ id: rule.id }) },
    )).status).toBe(400);
    expect((await listRecurrenceOccurrences(
      apiRequest(`/api/v1/recurrences/${rule.id}/occurrences?householdId=${householdId}&cursorDate=2030-01-01&cursorId=not-a-uuid`, memberId),
      { params: Promise.resolve({ id: rule.id }) },
    )).status).toBe(400);
    expect((await listRecurrenceOccurrences(
      apiRequest(`/api/v1/recurrences/${rule.id}/occurrences?householdId=${householdId}&cursorDate=2030-02-30&cursorId=${randomUUID()}`, memberId),
      { params: Promise.resolve({ id: rule.id }) },
    )).status).toBe(400);
    expect((await listRecurrenceOccurrences(
      apiRequest(`/api/v1/recurrences/${rule.id}/occurrences?householdId=${householdId}&cursorDate=2030-01-01`, memberId),
      { params: Promise.resolve({ id: rule.id }) },
    )).status).toBe(400);
    expect((await listRecurrenceOccurrences(
      apiRequest(`/api/v1/recurrences/${rule.id}/occurrences?householdId=${householdId}`, outsiderId),
      { params: Promise.resolve({ id: rule.id }) },
    )).status).toBe(404);
    expect((await listOccurrenceAudit(
      apiRequest(`/api/v1/recurrences/${rule.id}/occurrences/${occurrenceIds['pending']}/audit?householdId=${householdId}`, outsiderId),
      { params: Promise.resolve({ id: rule.id, occurrenceId: occurrenceIds['pending'] ?? '' }) },
    )).status).toBe(404);
    expect((await listOccurrenceAudit(
      apiRequest(`/api/v1/recurrences/${foreignRule.rows[0]?.id}/occurrences/${foreignOccurrence.rows[0]?.id}/audit?householdId=${householdId}`, memberId),
      { params: Promise.resolve({ id: foreignRule.rows[0]?.id ?? '', occurrenceId: foreignOccurrence.rows[0]?.id ?? '' }) },
    )).status).toBe(404);
    expect((await listRecurrences(apiRequest(`/api/v1/recurrences?householdId=${householdId}`, outsiderId))).status).toBe(404);
  });

  it('audits superseded future occurrences and preserves paid or individually edited rows', async () => {
    const householdId = randomUUID();
    const memberId = randomUUID();
    await setup.query('INSERT INTO households (id, name) VALUES ($1, $2)', [householdId, 'Sample recurrence audit household']);
    await setup.query("INSERT INTO household_members (household_id, user_id, role) VALUES ($1, $2, 'member')", [householdId, memberId]);
    const accountId = await createVerifiedAssetAccount(householdId);
    const dates = await setup.query<{ readonly first: Date; readonly second: Date; readonly third: Date; readonly shifted: Date }>(
      `SELECT current_date + 10 AS first, current_date + 17 AS second,
        current_date + 24 AS third, current_date + 11 AS shifted`,
    );
    const date = (value: Date) => value.toISOString().slice(0, 10);
    const schedule = dates.rows[0];
    if (schedule === undefined) throw new Error('Expected local test dates');
    const created = await createRecurrence(apiRequest('/api/v1/recurrences', memberId, {
      method: 'POST', headers: { 'idempotency-key': 'sample-recurrence-audit-create' },
      body: JSON.stringify({ householdId, description: 'Sample weekly bill', transactionType: 'expense',
        amountCents: 1200, responsibleParty: 'shared', intervalUnit: 'week', intervalCount: 1,
        startDate: date(schedule.first), endDate: null }),
    }));
    const rule = await created.json() as { readonly id: string };
    const occurrences = [
      { dueDate: schedule.first, status: 'planned', edited: false },
      { dueDate: schedule.second, status: 'pending', edited: false },
      { dueDate: schedule.third, status: 'paid', edited: false },
      { dueDate: schedule.shifted, status: 'planned', edited: true },
    ] as const;
    for (const entry of occurrences) {
      const transaction = await setup.query<{ readonly id: string }>(
        `INSERT INTO transactions
          (household_id, type, description, amount_cents, accounting_period, due_date, settled_at, status, responsible_party, account_id)
         VALUES ($1, 'expense', 'Sample weekly bill', 1200, date_trunc('month', $2::date)::date, $2::date,
           CASE WHEN $3 = 'paid' THEN clock_timestamp() ELSE NULL END, $3, 'shared', $4) RETURNING id`,
        [householdId, date(entry.dueDate), entry.status, accountId],
      );
      const link = await setup.query<{ readonly id: string }>(
        `INSERT INTO recurrence_occurrences (household_id, rule_id, occurrence_date, transaction_id, individually_edited_at)
         VALUES ($1, $2, $3::date, $4, CASE WHEN $5 THEN clock_timestamp() ELSE NULL END) RETURNING id`,
        [householdId, rule.id, date(entry.dueDate), transaction.rows[0]?.id, entry.edited],
      );
      if (entry.dueDate === schedule.first) expect(link.rows[0]?.id).toBeDefined();
    }

    const updated = await updateRecurrence(apiRequest(`/api/v1/recurrences/${rule.id}?householdId=${householdId}`, memberId, {
      method: 'PATCH', headers: { 'idempotency-key': 'sample-recurrence-audit-update' },
      body: JSON.stringify({ editScope: 'series', startDate: date(schedule.shifted) }),
    }), { params: Promise.resolve({ id: rule.id }) });
    expect(updated.status).toBe(200);
    const result = await setup.query<{ readonly due_date: Date; readonly status: string; readonly cancellation_reason_code: string | null; readonly cancelled_by_user_id: string | null; readonly previous_rule_snapshot: Record<string, unknown> | null }>(
      `SELECT transaction_row.due_date, transaction_row.status, occurrence.cancellation_reason_code,
        occurrence.cancelled_by_user_id, occurrence.previous_rule_snapshot
       FROM recurrence_occurrences occurrence JOIN transactions transaction_row
         ON transaction_row.household_id = occurrence.household_id AND transaction_row.id = occurrence.transaction_id
       WHERE occurrence.household_id = $1 AND occurrence.rule_id = $2 ORDER BY occurrence.occurrence_date`,
      [householdId, rule.id],
    );
    expect(result.rows.map((row) => row.status)).toEqual(['cancelled', 'planned', 'cancelled', 'paid']);
    expect(result.rows[0]).toMatchObject({ cancellation_reason_code: 'superseded_by_recurrence_change', cancelled_by_user_id: memberId });
    expect(result.rows[0]?.previous_rule_snapshot).toMatchObject({ intervalUnit: 'week', startDate: date(schedule.first) });
    expect(result.rows[1]?.cancellation_reason_code).toBeNull();
    expect(result.rows[3]?.cancellation_reason_code).toBeNull();
  });

  it('edits only the selected eligible occurrence and records its individual edit', async () => {
    const householdId = randomUUID();
    const memberId = randomUUID();
    await setup.query('INSERT INTO households (id, name) VALUES ($1, $2)', [householdId, 'Sample single occurrence household']);
    await setup.query("INSERT INTO household_members (household_id, user_id, role) VALUES ($1, $2, 'member')", [householdId, memberId]);
    const accountId = await createVerifiedAssetAccount(householdId);
    const dates = await setup.query<{ readonly first: Date; readonly selected: Date; readonly paid: Date }>(
      `SELECT current_date + 10 AS first, current_date + 17 AS selected, current_date + 24 AS paid`,
    );
    const schedule = dates.rows[0];
    if (schedule === undefined) throw new Error('Expected local test dates');
    const date = (value: Date) => value.toISOString().slice(0, 10);
    const defaultAccountingPeriod = date(schedule.first).slice(0, 7);
    const created = await createRecurrence(apiRequest('/api/v1/recurrences', memberId, {
      method: 'POST', headers: { 'idempotency-key': 'sample-single-occurrence-create' },
      body: JSON.stringify({ householdId, description: 'Sample recurring expense', transactionType: 'expense',
        amountCents: 1200, responsibleParty: 'shared', intervalUnit: 'week', intervalCount: 1,
        startDate: date(schedule.first), endDate: null }),
    }));
    const rule = await created.json() as { readonly id: string };
    const occurrenceIds: string[] = [];
    for (const [index, entry] of [
      { dueDate: schedule.first, status: 'planned' },
      { dueDate: schedule.selected, status: 'pending' },
      { dueDate: schedule.paid, status: 'paid' },
    ].entries()) {
      const transaction = await setup.query<{ readonly id: string }>(
        `INSERT INTO transactions
          (household_id, type, description, amount_cents, accounting_period, due_date, settled_at, status, responsible_party, account_id)
         VALUES ($1, 'expense', 'Sample recurring expense', 1200, date_trunc('month', $2::date)::date, $2::date,
           CASE WHEN $3 = 'paid' THEN clock_timestamp() ELSE NULL END, $3, 'shared', $4) RETURNING id`,
        [householdId, date(entry.dueDate), entry.status, accountId],
      );
      const link = await setup.query<{ readonly id: string }>(
        `INSERT INTO recurrence_occurrences (household_id, rule_id, occurrence_date, transaction_id)
         VALUES ($1, $2, $3::date, $4) RETURNING id`,
        [householdId, rule.id, date(entry.dueDate), transaction.rows[0]?.id],
      );
      const occurrenceId = link.rows[0]?.id;
      if (occurrenceId === undefined) throw new Error(`Expected occurrence ${index}`);
      occurrenceIds.push(occurrenceId);
    }

    const beforeEdit = await listRecurrences(apiRequest(`/api/v1/recurrences?householdId=${householdId}`, memberId));
    const listedRule = (await beforeEdit.json() as readonly { readonly id: string; readonly editableOccurrences: readonly { readonly id: string }[] }[])[0];
    expect(listedRule?.editableOccurrences.map((occurrence) => occurrence.id)).toEqual(occurrenceIds.slice(0, 2));

    const updated = await updateRecurrence(apiRequest(`/api/v1/recurrences/${rule.id}?householdId=${householdId}`, memberId, {
      method: 'PATCH', headers: { 'idempotency-key': 'sample-single-occurrence-update' },
      body: JSON.stringify({ editScope: 'occurrence', occurrenceId: occurrenceIds[1],
        description: 'Sample adjusted expense', amountCents: 2300, accountingPeriod: '2035-04' }),
    }), { params: Promise.resolve({ id: rule.id }) });
    expect(updated.status).toBe(200);

    const persisted = await setup.query<{ readonly occurrence_date: Date; readonly status: string; readonly description: string;
      readonly amount_cents: string; readonly accounting_period: string; readonly individually_edited_at: Date | null }>(
      `SELECT occurrence.occurrence_date, transaction_row.status, transaction_row.description,
         transaction_row.amount_cents, to_char(transaction_row.accounting_period, 'YYYY-MM') AS accounting_period,
         occurrence.individually_edited_at
       FROM recurrence_occurrences occurrence JOIN transactions transaction_row
         ON transaction_row.household_id = occurrence.household_id AND transaction_row.id = occurrence.transaction_id
       WHERE occurrence.household_id = $1 AND occurrence.rule_id = $2 ORDER BY occurrence.occurrence_date`,
      [householdId, rule.id],
    );
    expect(persisted.rows.map((row) => [row.status, row.description, Number(row.amount_cents), row.accounting_period, row.individually_edited_at !== null]))
      .toEqual([
        ['planned', 'Sample recurring expense', 1200, defaultAccountingPeriod, false],
        ['pending', 'Sample adjusted expense', 2300, '2035-04', true],
        ['paid', 'Sample recurring expense', 1200, defaultAccountingPeriod, false],
      ]);
    const unchangedRule = await setup.query<{ readonly description: string; readonly amount_cents: string }>(
      'SELECT description, amount_cents FROM recurrence_rules WHERE household_id = $1 AND id = $2', [householdId, rule.id],
    );
    expect(unchangedRule.rows[0]).toEqual({ description: 'Sample recurring expense', amount_cents: '1200' });
    const audit = await setup.query<{ readonly actor_user_id: string }>(
      `SELECT actor_user_id FROM audit_events WHERE household_id = $1 AND entity_type = 'transactions'
         AND entity_id = (SELECT transaction_id FROM recurrence_occurrences WHERE id = $2)
       ORDER BY created_at DESC LIMIT 1`, [householdId, occurrenceIds[1]],
    );
    expect(audit.rows[0]?.actor_user_id).toBe(memberId);
    const replay = await updateRecurrence(apiRequest(`/api/v1/recurrences/${rule.id}?householdId=${householdId}`, memberId, {
      method: 'PATCH', headers: { 'idempotency-key': 'sample-single-occurrence-update' },
      body: JSON.stringify({ editScope: 'occurrence', occurrenceId: occurrenceIds[1],
        description: 'Sample adjusted expense', amountCents: 2300, accountingPeriod: '2035-04' }),
    }), { params: Promise.resolve({ id: rule.id }) });
    expect(replay.status).toBe(200);
    const editAuditCount = await setup.query<{ readonly count: string }>(
      `SELECT count(*) FROM audit_events WHERE household_id = $1 AND entity_type = 'transactions'
         AND entity_id = (SELECT transaction_id FROM recurrence_occurrences WHERE id = $2) AND action = 'UPDATE'`,
      [householdId, occurrenceIds[1]],
    );
    expect(editAuditCount.rows[0]?.count).toBe('1');
    const auditResponse = await listOccurrenceAudit(
      apiRequest(`/api/v1/recurrences/${rule.id}/occurrences/${occurrenceIds[1]}/audit?householdId=${householdId}`, memberId),
      { params: Promise.resolve({ id: rule.id, occurrenceId: occurrenceIds[1] ?? '' }) },
    );
    const auditPage = await auditResponse.json() as { readonly items: readonly {
      readonly entityType: string; readonly action: string; readonly actorUserId: string | null;
      readonly createdAt: string; readonly previousState: Record<string, unknown> | null;
      readonly subsequentState: Record<string, unknown> | null;
    }[] };
    const transactionUpdate = auditPage.items.find((event) => event.entityType === 'transactions' && event.action === 'UPDATE');
    expect(transactionUpdate?.actorUserId).toBe(memberId);
    expect(Date.parse(transactionUpdate?.createdAt ?? '')).toBeGreaterThan(0);
    expect(transactionUpdate?.previousState).toMatchObject({ description: 'Sample recurring expense', amount_cents: 1200 });
    expect(transactionUpdate?.subsequentState).toMatchObject({
      description: 'Sample adjusted expense', amount_cents: 2300, accounting_period: '2035-04-01',
    });
    const afterEdit = await listRecurrences(apiRequest(`/api/v1/recurrences?householdId=${householdId}`, memberId));
    const editedRule = (await afterEdit.json() as readonly { readonly id: string; readonly editableOccurrences: readonly { readonly id: string }[] }[])[0];
    expect(editedRule?.editableOccurrences.map((occurrence) => occurrence.id)).toEqual(occurrenceIds.slice(0, 2));

    const editedAgain = await updateRecurrence(apiRequest(`/api/v1/recurrences/${rule.id}?householdId=${householdId}`, memberId, {
      method: 'PATCH', headers: { 'idempotency-key': 'sample-single-occurrence-repeat' },
      body: JSON.stringify({ editScope: 'occurrence', occurrenceId: occurrenceIds[1], amountCents: 2400 }),
    }), { params: Promise.resolve({ id: rule.id }) });
    expect(editedAgain.status).toBe(200);
    const repeatedEditAuditCount = await setup.query<{ readonly count: string }>(
      `SELECT count(*) FROM audit_events WHERE household_id = $1 AND entity_type = 'transactions'
         AND entity_id = (SELECT transaction_id FROM recurrence_occurrences WHERE id = $2) AND action = 'UPDATE'`,
      [householdId, occurrenceIds[1]],
    );
    expect(repeatedEditAuditCount.rows[0]?.count).toBe('2');
    const paidEdit = await updateRecurrence(apiRequest(`/api/v1/recurrences/${rule.id}?householdId=${householdId}`, memberId, {
      method: 'PATCH', headers: { 'idempotency-key': 'sample-paid-occurrence-edit' },
      body: JSON.stringify({ editScope: 'occurrence', occurrenceId: occurrenceIds[2], amountCents: 2400 }),
    }), { params: Promise.resolve({ id: rule.id }) });
    expect(paidEdit.status).toBe(409);
  });

  it('applies a series edit from its selected occurrence and preserves prior, paid, and individually edited rows', async () => {
    const householdId = randomUUID();
    const memberId = randomUUID();
    await setup.query('INSERT INTO households (id, name) VALUES ($1, $2)', [householdId, 'Sample series scope household']);
    await setup.query("INSERT INTO household_members (household_id, user_id, role) VALUES ($1, $2, 'member')", [householdId, memberId]);
    const accountId = await createVerifiedAssetAccount(householdId);
    const dates = await setup.query<{ readonly first: Date; readonly selected: Date; readonly incompatible: Date;
      readonly compatible: Date; readonly edited: Date; readonly paid: Date }>(
      `SELECT current_date + 10 AS first, current_date + 17 AS selected, current_date + 24 AS incompatible,
        current_date + 31 AS compatible, current_date + 38 AS edited, current_date + 45 AS paid`,
    );
    const schedule = dates.rows[0];
    if (schedule === undefined) throw new Error('Expected local test dates');
    const date = (value: Date) => value.toISOString().slice(0, 10);
    const created = await createRecurrence(apiRequest('/api/v1/recurrences', memberId, {
      method: 'POST', headers: { 'idempotency-key': 'sample-series-scope-create' },
      body: JSON.stringify({ householdId, description: 'Sample scheduled transfer', transactionType: 'expense',
        amountCents: 1200, responsibleParty: 'shared', intervalUnit: 'week', intervalCount: 1,
        startDate: date(schedule.first), endDate: null }),
    }));
    const rule = await created.json() as { readonly id: string };
    const occurrenceIds = new Map<string, string>();
    for (const entry of [
      { key: 'first', dueDate: schedule.first, status: 'planned', edited: false },
      { key: 'selected', dueDate: schedule.selected, status: 'pending', edited: false },
      { key: 'incompatible', dueDate: schedule.incompatible, status: 'pending', edited: false },
      { key: 'compatible', dueDate: schedule.compatible, status: 'pending', edited: false },
      { key: 'edited', dueDate: schedule.edited, status: 'planned', edited: true },
      { key: 'paid', dueDate: schedule.paid, status: 'paid', edited: false },
    ] as const) {
      const transaction = await setup.query<{ readonly id: string }>(
        `INSERT INTO transactions
          (household_id, type, description, amount_cents, accounting_period, due_date, settled_at, status, responsible_party, account_id)
         VALUES ($1, 'expense', 'Sample scheduled transfer', 1200, date_trunc('month', $2::date)::date, $2::date,
           CASE WHEN $3 = 'paid' THEN clock_timestamp() ELSE NULL END, $3, 'shared', $4) RETURNING id`,
        [householdId, date(entry.dueDate), entry.status, accountId],
      );
      const linked = await setup.query<{ readonly id: string }>(
        `INSERT INTO recurrence_occurrences (household_id, rule_id, occurrence_date, transaction_id, individually_edited_at)
         VALUES ($1, $2, $3::date, $4, CASE WHEN $5 THEN clock_timestamp() ELSE NULL END) RETURNING id`,
        [householdId, rule.id, date(entry.dueDate), transaction.rows[0]?.id, entry.edited],
      );
      const occurrenceId = linked.rows[0]?.id;
      if (occurrenceId === undefined) throw new Error(`Expected ${entry.key} occurrence`);
      occurrenceIds.set(entry.key, occurrenceId);
    }

    const updated = await updateRecurrence(apiRequest(`/api/v1/recurrences/${rule.id}?householdId=${householdId}`, memberId, {
      method: 'PATCH', headers: { 'idempotency-key': 'sample-series-scope-update' },
      body: JSON.stringify({ editScope: 'series', occurrenceId: occurrenceIds.get('selected'),
        intervalUnit: 'week', intervalCount: 2, amountCents: 2000 }),
    }), { params: Promise.resolve({ id: rule.id }) });
    expect(updated.status).toBe(200);

    const persisted = await setup.query<{ readonly due_date: Date; readonly status: string; readonly amount_cents: string;
      readonly cancellation_reason_code: string | null; readonly individually_edited_at: Date | null }>(
      `SELECT transaction_row.due_date, transaction_row.status, transaction_row.amount_cents,
         occurrence.cancellation_reason_code, occurrence.individually_edited_at
       FROM recurrence_occurrences occurrence JOIN transactions transaction_row
         ON transaction_row.household_id = occurrence.household_id AND transaction_row.id = occurrence.transaction_id
       WHERE occurrence.household_id = $1 AND occurrence.rule_id = $2 ORDER BY occurrence.occurrence_date`,
      [householdId, rule.id],
    );
    expect(persisted.rows.map((row) => [date(row.due_date), row.status, Number(row.amount_cents),
      row.cancellation_reason_code, row.individually_edited_at !== null])).toEqual([
      [date(schedule.first), 'planned', 1200, null, false],
      [date(schedule.selected), 'pending', 2000, null, false],
      [date(schedule.incompatible), 'cancelled', 1200, 'superseded_by_recurrence_change', false],
      [date(schedule.compatible), 'pending', 2000, null, false],
      [date(schedule.edited), 'planned', 1200, null, true],
      [date(schedule.paid), 'paid', 1200, null, false],
    ]);
    const updatedRule = await setup.query<{ readonly start_date: Date; readonly interval_count: number }>(
      'SELECT start_date, interval_count FROM recurrence_rules WHERE household_id = $1 AND id = $2',
      [householdId, rule.id],
    );
    expect(date(updatedRule.rows[0]!.start_date)).toBe(date(schedule.selected));
    expect(updatedRule.rows[0]?.interval_count).toBe(2);
  });

  it('tracks planned and completed Vault movements, requires accounts, and preserves reversals in audit', async () => {
    const householdId = randomUUID();
    const memberId = randomUUID();
    await setup.query('INSERT INTO households (id, name) VALUES ($1, $2)', [householdId, 'Sample Vault API household']);
    await setup.query("INSERT INTO household_members (household_id, user_id, role) VALUES ($1, $2, 'member')", [householdId, memberId]);
    const account = await setup.query<{ readonly id: string }>(
      "INSERT INTO accounts (household_id, name, type) VALUES ($1, 'Sample transfer account', 'checking') RETURNING id",
      [householdId],
    );
    const accountId = account.rows[0]?.id;
    if (accountId === undefined) throw new Error('Expected a Vault test account');
    await confirmFixtureAssetAccount(householdId, accountId);

    const invalidCompleted = await createVaultMovement(apiRequest('/api/v1/vault', memberId, {
      method: 'POST', headers: { 'idempotency-key': 'sample-vault-invalid' },
      body: JSON.stringify({ householdId, description: 'Completed without account', direction: 'contribution', amountCents: 1000, movementDate: '2026-09-26', status: 'completed' }),
    }));
    expect(invalidCompleted.status).toBe(400);

    const contributionResponse = await createVaultMovement(apiRequest('/api/v1/vault', memberId, {
      method: 'POST', headers: { 'idempotency-key': 'sample-vault-contribution' },
      body: JSON.stringify({ householdId, description: 'Sample reserve contribution', direction: 'contribution', amountCents: 10_000, movementDate: '2026-09-26', status: 'completed', accountId }),
    }));
    expect(contributionResponse.status).toBe(201);
    const contribution = await contributionResponse.json() as { readonly id: string; readonly accountImpactCents: number };
    expect(contribution.accountImpactCents).toBe(-10_000);

    const plannedResponse = await createVaultMovement(apiRequest('/api/v1/vault', memberId, {
      method: 'POST', headers: { 'idempotency-key': 'sample-vault-planned' },
      body: JSON.stringify({ householdId, description: 'Sample planned withdrawal', direction: 'withdrawal', amountCents: 1000, movementDate: '2026-09-27', status: 'planned' }),
    }));
    expect(plannedResponse.status).toBe(201);
    const planned = await plannedResponse.json() as { readonly id: string };

    const cancelledPlannedResponse = await createVaultMovement(apiRequest('/api/v1/vault', memberId, {
      method: 'POST', headers: { 'idempotency-key': 'sample-vault-cancelled-planned' },
      body: JSON.stringify({ householdId, description: 'Sample planned movement for cancellation', direction: 'contribution', amountCents: 250, movementDate: '2026-09-28', status: 'planned' }),
    }));
    const cancelledPlanned = await cancelledPlannedResponse.json() as { readonly id: string };
    const cancelledSuccessfully = await cancelVaultMovement(apiRequest(`/api/v1/vault/movements/${cancelledPlanned.id}/cancel?householdId=${householdId}`, memberId, {
      method: 'POST', headers: { 'idempotency-key': 'sample-vault-cancel-planned' },
    }), { params: Promise.resolve({ id: cancelledPlanned.id }) });
    expect(cancelledSuccessfully.status).toBe(200);

    const completedResponse = await completeVaultMovement(apiRequest(`/api/v1/vault/movements/${planned.id}/complete`, memberId, {
      method: 'POST', headers: { 'idempotency-key': 'sample-vault-complete' }, body: JSON.stringify({ householdId, accountId }),
    }), { params: Promise.resolve({ id: planned.id }) });
    expect(completedResponse.status).toBe(200);
    const completedList = await listVault(apiRequest(`/api/v1/vault?householdId=${householdId}`, memberId));
    expect(await completedList.json()).toMatchObject({ balanceCents: 9000 });

    const reversedResponse = await reverseVaultMovement(apiRequest(`/api/v1/vault/movements/${contribution.id}/reverse`, memberId, {
      method: 'POST', headers: { 'idempotency-key': 'sample-vault-reverse' }, body: JSON.stringify({ householdId, reason: 'Sample duplicate entry' }),
    }), { params: Promise.resolve({ id: contribution.id }) });
    expect(reversedResponse.status).toBe(200);
    const reversedList = await listVault(apiRequest(`/api/v1/vault?householdId=${householdId}`, memberId));
    expect(await reversedList.json()).toMatchObject({ balanceCents: -1000 });

    const auditResponse = await getVaultMovementAudit(apiRequest(`/api/v1/vault/movements/${contribution.id}/audit?householdId=${householdId}`, memberId), {
      params: Promise.resolve({ id: contribution.id }),
    });
    expect(auditResponse.status).toBe(200);
    expect(await auditResponse.json()).toMatchObject({ items: [{ action: 'UPDATE' }, { action: 'INSERT' }], nextCursor: null });

    const cancelledResponse = await cancelVaultMovement(apiRequest(`/api/v1/vault/movements/${planned.id}/cancel?householdId=${householdId}`, memberId, {
      method: 'POST', headers: { 'idempotency-key': 'sample-vault-cancel' },
    }), { params: Promise.resolve({ id: planned.id }) });
    expect(cancelledResponse.status).toBe(409);
  });

  it('permanently removes reserve movements together with account postings and audit history', async () => {
    const householdId = randomUUID();
    const memberId = randomUUID();
    await setup.query('INSERT INTO households (id, name) VALUES ($1, $2)', [householdId, 'Permanent Vault removal']);
    await setup.query("INSERT INTO household_members (household_id, user_id, role) VALUES ($1, $2, 'member')", [householdId, memberId]);
    const accountId = await createVerifiedAssetAccount(householdId);
    const created = await createVaultMovement(apiRequest('/api/v1/vault', memberId, {
      method: 'POST', headers: { 'idempotency-key': 'permanent-vault-contribution' },
      body: JSON.stringify({ householdId, description: 'Reserve contribution', direction: 'contribution', amountCents: 5000, movementDate: '2026-09-20', status: 'completed', accountId }),
    }));
    const movement = await created.json() as { readonly id: string };
    const removed = await permanentlyRemoveVaultMovement(apiRequest(`/api/v1/vault/movements/${movement.id}/remove`, memberId, {
      method: 'POST', headers: { 'idempotency-key': 'permanent-vault-contribution-remove' },
      body: JSON.stringify({ householdId }),
    }), { params: Promise.resolve({ id: movement.id }) });

    expect(removed.status).toBe(200);
    expect(await (await listVault(apiRequest(`/api/v1/vault?householdId=${householdId}`, memberId))).json()).toMatchObject({ balanceCents: 0, items: [] });
    expect((await setup.query("SELECT id FROM vault_movements WHERE household_id = $1 AND id = $2", [householdId, movement.id])).rows).toHaveLength(0);
    expect((await setup.query("SELECT id FROM audit_events WHERE household_id = $1 AND ((entity_type = 'vault_movements' AND entity_id = $2) OR (entity_type = 'account_postings' AND entity_id IN (SELECT id FROM account_postings WHERE household_id = $1 AND source_type = 'vault_movement' AND source_id = $2)))", [householdId, movement.id])).rows).toHaveLength(0);
    expect((await setup.query("SELECT id FROM account_postings WHERE household_id = $1 AND source_type = 'vault_movement' AND source_id = $2", [householdId, movement.id])).rows).toHaveLength(0);
    const accounts = await listAccounts(apiRequest(`/api/v1/accounts?householdId=${householdId}`, memberId));
    expect((await accounts.json() as readonly { id: string; currentBalanceCents: number }[]).find((account) => account.id === accountId)?.currentBalanceCents).toBe(0);
  });

  it('records historical Vault movements without replaying cash already covered by the account snapshot', async () => {
    const householdId = randomUUID();
    const memberId = randomUUID();
    await setup.query('INSERT INTO households (id, name) VALUES ($1, $2)', [householdId, 'Historical Vault household']);
    await setup.query("INSERT INTO household_members (household_id, user_id, role) VALUES ($1, $2, 'member')", [householdId, memberId]);
    const account = await setup.query<{ readonly id: string }>(
      "INSERT INTO accounts (household_id, name, type, balance_class) VALUES ($1, 'Snapshot account', 'checking', 'asset') RETURNING id",
      [householdId],
    );
    const accountId = account.rows[0]?.id;
    if (accountId === undefined) throw new Error('Expected a historical Vault test account');
    await setup.query(
      "INSERT INTO account_opening_snapshots (household_id, account_id, balance_cents, as_of_date, actor_user_id) VALUES ($1, $2, 0, DATE '2026-10-03', $3)",
      [householdId, accountId, memberId],
    );

    const response = await createVaultMovement(apiRequest('/api/v1/vault', memberId, {
      method: 'POST', headers: { 'idempotency-key': 'historical-vault-contribution' },
      body: JSON.stringify({ householdId, description: 'Historical reserve contribution', direction: 'contribution', amountCents: 2482971, movementDate: '2026-02-26', status: 'completed', accountId }),
    }));
    expect(response.status).toBe(201);
    const movement = await response.json() as { readonly id: string; readonly accountImpactCents: number };
    expect(movement.accountImpactCents).toBe(0);

    const list = await listVault(apiRequest(`/api/v1/vault?householdId=${householdId}`, memberId));
    expect(await list.json()).toMatchObject({ balanceCents: 2482971, items: [{ id: movement.id, accountImpactCents: 0 }] });
    const postings = await setup.query<{ readonly count: string }>(
      "SELECT count(*)::text AS count FROM account_postings WHERE household_id = $1 AND source_type = 'vault_movement' AND source_id = $2",
      [householdId, movement.id],
    );
    expect(postings.rows[0]?.count).toBe('0');
  });

  it('edits a completed Vault movement with an audited account-ledger reversal and replacement', async () => {
    const householdId = randomUUID();
    const memberId = randomUUID();
    await setup.query('INSERT INTO households (id, name) VALUES ($1, $2)', [householdId, 'Editable Vault household']);
    await setup.query("INSERT INTO household_members (household_id, user_id, role) VALUES ($1, $2, 'member')", [householdId, memberId]);
    const accountId = await createVerifiedAssetAccount(householdId);
    const created = await createVaultMovement(apiRequest('/api/v1/vault', memberId, {
      method: 'POST', headers: { 'idempotency-key': 'editable-vault-original' },
      body: JSON.stringify({ householdId, description: 'Initial contribution', direction: 'contribution', amountCents: 10_000, movementDate: '2026-02-26', status: 'completed', accountId }),
    }));
    const original = await created.json() as { readonly id: string };

    const invalidDateEdit = await updateVaultMovement(apiRequest(`/api/v1/vault/movements/${original.id}`, memberId, {
      method: 'PATCH', headers: { 'idempotency-key': 'editable-vault-before-snapshot' },
      body: JSON.stringify({ householdId, description: 'Invalid snapshot crossing', direction: 'contribution', amountCents: 10_000, movementDate: '2019-12-31', accountId }),
    }), { params: Promise.resolve({ id: original.id }) });
    expect(invalidDateEdit.status).toBe(400);

    const updated = await updateVaultMovement(apiRequest(`/api/v1/vault/movements/${original.id}`, memberId, {
      method: 'PATCH', headers: { 'idempotency-key': 'editable-vault-update' },
      body: JSON.stringify({ householdId, description: 'Corrected reserve withdrawal', direction: 'withdrawal', amountCents: 3000, movementDate: '2026-03-01', accountId }),
    }), { params: Promise.resolve({ id: original.id }) });
    expect(updated.status).toBe(200);
    expect(await updated.json()).toMatchObject({ id: original.id, description: 'Corrected reserve withdrawal', direction: 'withdrawal', amountCents: 3000, movementDate: '2026-03-01', accountImpactCents: 3000 });

    const postings = await setup.query<{ readonly source_revision: number; readonly amount_cents: string; readonly reversal_of: string | null }>(
      "SELECT source_revision, amount_cents::text, reversal_of FROM account_postings WHERE household_id = $1 AND source_type = 'vault_movement' AND source_id = $2 ORDER BY source_revision",
      [householdId, original.id],
    );
    expect(postings.rows.map((posting) => [posting.source_revision, posting.amount_cents, posting.reversal_of !== null])).toEqual([
      [1, '-10000', false], [2, '10000', true], [3, '3000', false],
    ]);
    const descriptionOnly = await updateVaultMovement(apiRequest(`/api/v1/vault/movements/${original.id}`, memberId, {
      method: 'PATCH', headers: { 'idempotency-key': 'editable-vault-description-only' },
      body: JSON.stringify({ householdId, description: 'Renamed reserve movement', direction: 'withdrawal', amountCents: 3000, movementDate: '2026-03-01', accountId }),
    }), { params: Promise.resolve({ id: original.id }) });
    expect(descriptionOnly.status).toBe(200);
    const postingsAfterDescription = await setup.query<{ readonly count: string }>(
      "SELECT count(*)::text AS count FROM account_postings WHERE household_id = $1 AND source_type = 'vault_movement' AND source_id = $2",
      [householdId, original.id],
    );
    expect(postingsAfterDescription.rows[0]?.count).toBe('3');
    const vault = await listVault(apiRequest(`/api/v1/vault?householdId=${householdId}`, memberId));
    expect(await vault.json()).toMatchObject({ balanceCents: -3000, items: [{ id: original.id, accountImpactCents: 3000 }] });
  });
});
