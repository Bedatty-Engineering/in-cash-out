import { expect, test, type BrowserContext } from '@playwright/test';

const password = process.env['LOCAL_SEED_PASSWORD'];
if (password === undefined || password.length === 0) throw new Error('LOCAL_SEED_PASSWORD must be provided by the local environment');

test('installment plan UI previews and records an auditable three-payment schedule', async ({ browser }) => {
  const context: BrowserContext = await browser.newContext({ viewport: { width: 2048, height: 1254 } });
  const page = await context.newPage();
  const householdId = '00000000-0000-4000-8000-000000000001';
  const planId = '50000000-0000-4000-8000-000000000001';
  let created: Record<string, unknown> | null = null;
  let auditPageRequests = 0;
  let deleteRequests = 0;
  const pageErrors: string[] = [];
  page.on('pageerror', (error) => pageErrors.push(error.message));
  await page.route('**/api/v1/installment-plans**', async (route) => {
    const request = route.request();
    if (request.method() === 'DELETE') {
      deleteRequests += 1;
      await route.fulfill({ status: 204 });
      return;
    }
    if (request.method() === 'POST') {
      created = request.postDataJSON() as Record<string, unknown>;
      await route.fulfill({ status: 201, contentType: 'application/json', body: JSON.stringify({
        id: planId, householdId, description: 'Laptop', totalAmountCents: 10000,
        installmentCount: 3, purchaseDate: '2026-09-10', firstDueDate: '2026-10-31',
        responsibleParty: 'shared', status: 'active', installments: [
          { id: 'occ-1', transactionId: 'txn-1', installmentNumber: 1, amountCents: 3333, dueDate: '2026-10-31', accountingPeriod: '2026-10', status: 'planned' },
          { id: 'occ-2', transactionId: 'txn-2', installmentNumber: 2, amountCents: 3333, dueDate: '2026-11-30', accountingPeriod: '2026-11', status: 'planned' },
          { id: 'occ-3', transactionId: 'txn-3', installmentNumber: 3, amountCents: 3334, dueDate: '2026-12-31', accountingPeriod: '2026-12', status: 'planned' },
        ],
      }) });
      return;
    }
    const url = new URL(request.url());
    if (url.pathname.endsWith('/audit')) {
      auditPageRequests += 1;
      const secondPage = url.searchParams.has('cursorId');
      await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ items: [{ id: secondPage ? 'audit-2' : 'audit-1', entityType: 'installment_plans', action: secondPage ? 'UPDATE' : 'INSERT', createdAt: secondPage ? '2026-09-26T10:01:00.000Z' : '2026-09-26T10:00:00.000Z', previousState: secondPage ? { total_amount_cents: 100 } : null, subsequentState: { total_amount_cents: secondPage ? 120 : 100 } }], nextCursor: secondPage ? null : { createdAt: '2026-09-26T10:00:00.000000Z', id: 'audit-1' } }) });
      return;
    }
    if (url.pathname === `/api/v1/installment-plans/${planId}`) {
      await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ id: planId, description: 'Laptop', totalAmountCents: 10000, installmentCount: 3, purchaseDate: '2026-09-10', firstDueDate: '2026-10-31', responsibleParty: 'shared', status: 'active', paidCount: 0, activeAmountCents: 10000, installments: [
        { id: 'occ-1', transactionId: 'txn-1', installmentNumber: 1, amountCents: 3333, dueDate: '2026-10-31', accountingPeriod: '2026-10', status: 'planned' },
        { id: 'occ-2', transactionId: 'txn-2', installmentNumber: 2, amountCents: 3333, dueDate: '2026-11-30', accountingPeriod: '2026-11', status: 'planned' },
        { id: 'occ-3', transactionId: 'txn-3', installmentNumber: 3, amountCents: 3334, dueDate: '2026-12-31', accountingPeriod: '2026-12', status: 'planned' },
      ] }) });
      return;
    }
    await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ items: created ? [{ id: planId, description: 'Laptop', totalAmountCents: 10000, installmentCount: 3, purchaseDate: '2026-09-10', firstDueDate: '2026-10-31', responsibleParty: 'shared', status: 'active', paidCount: 0, activeAmountCents: 10000 }] : [], nextCursor: null }) });
  });

  try {
    await page.goto('/login');
    await page.getByLabel('Email address').fill('he@local.example.invalid');
    await page.getByLabel('Password').fill(password);
    await page.getByRole('button', { name: 'Sign in' }).click();
    await expect(page).toHaveURL(/\/dashboard$/);
    await page.goto('/installments');
    await expect(page.getByRole('heading', { name: 'Installments', exact: true })).toBeVisible();
    await expect(page.locator('.app-header').getByRole('button', { name: 'Refresh' })).toHaveCount(0);
    await page.getByRole('button', { name: 'Add installment plan' }).click();
    await page.getByLabel('Purchase description').fill('Laptop');
    await page.getByLabel('Total amount').fill('100.00');
    await page.getByLabel('Number of installments').fill('3');
    await page.getByLabel('Purchase date').fill('2026-09-10');
    await page.getByLabel('First due date').fill('2026-10-31');
    await page.getByRole('button', { name: 'Create plan' }).click();
    await expect.poll(() => created).toMatchObject({ householdId, totalAmountCents: 10000, installmentCount: 3, purchaseDate: '2026-09-10', firstDueDate: '2026-10-31' });
    await expect(page.getByText('Installment 1 of 3')).toBeVisible();
    await expect(page.locator('.installment-resource-row')).toHaveCount(1);
    const refreshButton = page.locator('.installment-section-heading').getByRole('button', { name: 'Refresh' });
    await expect(refreshButton).toBeVisible();
    await expect(refreshButton).toHaveAttribute('aria-label', 'Refresh');
    await expect(page.getByText('View installments (3)')).toBeVisible();
    const itemActionAlignment = await page.locator('.installment-resource-row').evaluate((row) => {
      const card = row.closest('.installment-list-card')?.getBoundingClientRect();
      const actions = row.querySelector('.installment-resource-actions')?.getBoundingClientRect();
      return card && actions ? card.right - actions.right : Number.POSITIVE_INFINITY;
    });
    expect(itemActionAlignment).toBeLessThan(32);
    const itemMenu = page.locator('.installment-resource-actions details.action-menu');
    await itemMenu.locator('summary').click();
    await expect(itemMenu).toHaveAttribute('open', '');
    await page.getByRole('heading', { name: 'Your plans' }).click();
    await expect(itemMenu).not.toHaveAttribute('open', '');
    expect(pageErrors).toEqual([]);
    await expect(page.getByText(/Due 2026-10-31 · competence 2026-10/)).toBeVisible();
    await expect(page.locator('.installment-item-copy span').first()).toContainText('R$');
    await page.getByText('Series audit history (1 events)').click();
    await expect(page.getByText('installment_plans · INSERT')).toBeVisible();
    await page.getByRole('button', { name: 'Load more events' }).click();
    await expect(page.getByText('installment_plans · UPDATE')).toBeVisible();
    expect(auditPageRequests).toBe(2);
    await page.locator('.installment-resource-actions .action-menu > summary').click();
    await page.getByRole('button', { name: 'Delete installment plan' }).click();
    await expect(page.getByRole('dialog', { name: 'Delete installment plan permanently?' })).toBeVisible();
    await page.getByRole('button', { name: 'Confirm permanent deletion' }).click();
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await expect(page.getByRole('heading', { name: 'Laptop' })).toHaveCount(0);
    expect(deleteRequests).toBe(1);
  } finally { await context.close(); }
});
