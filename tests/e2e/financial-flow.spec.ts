import { randomUUID } from 'node:crypto';

import { expect, test, type BrowserContext, type Page } from '@playwright/test';

const password = process.env['LOCAL_SEED_PASSWORD'];
if (password === undefined || password.length === 0) {
  throw new Error('LOCAL_SEED_PASSWORD must be provided by the local environment');
}
const seedPassword: string = password;
const baseUrl = process.env['E2E_BASE_URL'] ?? 'http://web:3000';

function absoluteUrl(path: string): string {
  return new URL(path, baseUrl).toString();
}

async function signIn(context: BrowserContext, email: string): Promise<Page> {
  const page = await context.newPage();
  page.on('pageerror', (error) => console.error(`Browser page error: ${error.message}`));
  page.on('console', (message) => {
    if (message.type() === 'error') console.error(`Browser console error: ${message.text()}`);
  });
  for (const path of [
    '/favicon-32.png',
    '/icon-192.png',
    '/in-cash-out-logo.png',
    '/in-cash-out-symbol.png',
    '/in-cash-out-loading.png',
    '/in-cash-out-loading-128.png',
    '/in-cash-out-loading-256.png',
  ]) {
    const response = await page.request.get(absoluteUrl(path), { maxRedirects: 0 });
    expect(response.status(), `${path} should be served without authentication`).toBe(200);
    expect(response.headers()['content-type'], `${path} should be a PNG`).toContain('image/png');
  }

  await page.goto(absoluteUrl('/login'));
  await expect(page.locator('link[rel="shortcut icon"]')).toHaveAttribute('href', '/favicon-32.png');
  const loginLogo = page.locator('.brand-logo-wrap img');
  await expect(loginLogo).toHaveAttribute('alt', 'in-cash-out');
  await expect.poll(() => loginLogo.evaluate((image) => (image as HTMLImageElement).naturalWidth)).toBeGreaterThan(0);
  await page.getByLabel('Email address').fill(email);
  await page.getByLabel('Password').fill(seedPassword);
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page).toHaveURL(/\/dashboard$/);
  await expect(page.getByRole('heading', { name: 'Monthly overview', exact: true })).toBeVisible();
  const headerSymbol = page.locator('.brand-symbol-wrap img');
  await expect(headerSymbol).toHaveAttribute('src', expect.stringContaining('in-cash-out-symbol.png'));
  await expect.poll(() => headerSymbol.evaluate((image) => (image as HTMLImageElement).naturalWidth)).toBeGreaterThan(0);
  return page;
}

test('monthly dashboard is the first protected page after sign-in', async ({ browser }) => {
  const context = await browser.newContext();
  try {
    const page = await signIn(context, 'he@local.example.invalid');
    await expect(page.locator('.dashboard-result .dashboard-label')).toHaveText('Result');
    await expect(page.getByRole('heading', { name: 'Additional indicators' })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Pix outflows', exact: true })).toBeVisible();
    await expect(page.getByText('Legacy Pix register plus paid Food Pix; not an expense total')).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Loans receivable', exact: true })).toBeVisible();
    await expect(page.getByLabel('Accounting period')).toHaveValue(/^\d{4}-\d{2}$/);
    await expect(page.getByText('Included in total expenses')).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Investments', exact: true })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Income and expenses' })).toBeVisible();
    await expect(page.getByRole('region', { name: 'Realized vs projected' })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Remaining forecast' })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Planned' })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Pending' })).toBeVisible();
    await expect(page.getByText('Projected result')).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Expense mix' })).toBeVisible();
    await expect(page.getByRole('region', { name: 'Realized vs projected' })).toBeVisible();
    await page.getByLabel('Accounting period').fill('2026-01');
    await expect(page.getByText('Paid totals for January 2026.')).toBeVisible();
    await expect(page.getByRole('img', { name: 'Income R$2,500.00; Expenses R$0.00.' })).toBeVisible();
    if (process.env['CAPTURE_DASHBOARD_SCREENSHOTS'] === 'true') {
      await page.screenshot({ path: 'artifacts/monthly-dashboard-desktop.png', fullPage: true });
    }
    await page.setViewportSize({ width: 390, height: 844 });
    await expect(page.getByRole('heading', { name: 'Additional indicators' })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Expense mix' })).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    if (process.env['CAPTURE_DASHBOARD_SCREENSHOTS'] === 'true') {
      await page.screenshot({ path: 'artifacts/monthly-dashboard-mobile.png', fullPage: true });
    }
  } finally {
    await context.close();
  }
});

test('annual view filters flows and opens matching monthly transactions at mobile width', async ({ browser }) => {
  const context = await browser.newContext();
  try {
    const page = await signIn(context, 'he@local.example.invalid');
    await page.getByRole('button', { name: 'Annual' }).click();
    await expect(page.getByRole('heading', { name: 'Annual overview' })).toBeVisible();
    await expect(page.getByRole('region', { name: 'Annual forecast' })).toBeVisible();
    await page.getByRole('button', { name: 'Monthly' }).click();
    await expect(page.getByRole('heading', { name: 'Monthly overview' })).toBeVisible();
    await page.getByRole('button', { name: 'Annual' }).click();
    await page.getByLabel('Year', { exact: true }).fill('2026');
    await expect(page.locator('.annual-months tbody tr')).toHaveCount(12);
    await expect(page.locator('.annual-months th', { hasText: 'Projected result' })).toBeVisible();
    await page.getByLabel('Year', { exact: true }).fill('');
    await expect(page.locator('p[role="alert"]')).toHaveText('Enter a valid four-digit year.');
    await expect(page.getByRole('heading', { name: 'Annual realized flows' })).toHaveCount(0);
    await page.getByLabel('Year', { exact: true }).fill('2026');
    await expect(page.locator('.annual-months tbody tr')).toHaveCount(12);
    await page.getByLabel('Responsible party filter').selectOption('he');
    await expect(page.getByText('Unaffected by flow filters')).toBeVisible();
    const account = await page.getByLabel('Account filter').locator('option:not([value=""])').first().getAttribute('value');
    expect(account).not.toBeNull();
    await page.getByLabel('Account filter').selectOption(account!);
    const category = await page.getByLabel('Category filter').locator('option:not([value=""])').first().getAttribute('value');
    expect(category).not.toBeNull();
    await page.getByLabel('Category filter').selectOption(category!);
    await page.setViewportSize({ width: 390, height: 844 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    await page.getByRole('link', { name: 'View transactions for January 2026' }).click();
    await expect(page).toHaveURL(/\/transactions\?competence=2026-01&status=paid&responsibleParty=he/);
    await expect(page.getByLabel('Accounting period')).toHaveValue('2026-01');
    await expect(page.getByLabel('Status filter')).toHaveValue('paid');
    await expect(page.getByLabel('Responsible party filter')).toHaveValue('he');
    await expect(page.getByLabel('Account filter')).toHaveValue(account!);
    await expect(page.getByLabel('Category filter')).toHaveValue(category!);
    await expect(page.getByRole('navigation', { name: 'Transaction pages' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Previous page' })).toBeDisabled();
    await expect(page.getByRole('button', { name: 'Next page' })).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  } finally {
    await context.close();
  }
});

test('annual investment stock scale stays independent under filters and across viewports', async ({ browser }) => {
  const context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  try {
    const page = await signIn(context, 'he@local.example.invalid');
    const browserErrors: string[] = [];
    page.on('console', (message) => { if (message.type() === 'error') browserErrors.push(message.text()); });
    page.on('pageerror', (error) => browserErrors.push(error.message));
    const balances = [null, null, null, null, null, null, null, 0, 125, 125, 150, 175];
    await page.route('**/api/v1/dashboard/annual?*', async (route) => {
      const response = await route.fetch();
      const body = await response.json() as Record<string, unknown>;
      const year = String(body['year']);
      await route.fulfill({ json: {
        ...body,
        investmentBalanceByCompetence: balances.map((balanceCents, index) => ({ competence: `${year}-${String(index + 1).padStart(2, '0')}`, balanceCents })),
        investmentAvailability: 'available',
        yearEndBalances: { ...(body['yearEndBalances'] as Record<string, unknown>), investmentBalanceCents: 175 },
      } });
    });
    await page.getByRole('button', { name: 'Annual' }).click();
    await page.getByLabel('Year', { exact: true }).fill('2026');
    const stock = page.getByRole('region', { name: 'Investments balance by month end' });
    await expect(stock.getByRole('table', { name: 'Investments balance values' }).getByRole('row')).toHaveCount(13);
    await expect(stock.getByTestId('investment-stock-point')).toHaveCount(5);
    await expect(stock.getByText('Opening active from this month end', { exact: false })).toBeVisible();
    await expect(stock.getByRole('row', { name: /December 2026/ })).toContainText('R$1.75');
    const stockText = await stock.innerText();
    await page.getByLabel('Responsible party filter').selectOption('he');
    await expect.poll(() => stock.innerText()).toBe(stockText);
    for (const width of [1280, 768, 390, 375]) {
      await page.setViewportSize({ width, height: 844 });
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
      await expect(stock.getByTestId('investment-stock-point')).toHaveCount(5);
    }
    await page.getByRole('button', { name: 'Switch to Brazilian Portuguese' }).click();
    const localizedStock = page.getByRole('region').filter({ has: page.getByTestId('investment-stock-point') });
    await expect(localizedStock).toContainText(new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(1.75));
    await expect(localizedStock).not.toContainText('Investments balance by month end');
    expect(browserErrors).toEqual([]);
  } finally { await context.close(); }
});

test('annual dashboard ignores an obsolete response after switching ranges', async ({ browser }) => {
  const context = await browser.newContext();
  let releaseOld: (() => void) | undefined;
  try {
    const page = await signIn(context, 'he@local.example.invalid');
    await page.getByRole('button', { name: 'Annual' }).click();
    await expect(page.locator('.annual-months tbody tr')).toHaveCount(12);
    const oldBlocked = new Promise<void>((resolve) => { releaseOld = resolve; });
    await page.route('**/api/v1/dashboard/annual?*', async (route) => {
      const year = new URL(route.request().url()).searchParams.get('year');
      const response = await route.fetch();
      const body = await response.json();
      if (year === '2025') await oldBlocked;
      await route.fulfill({ json: { ...body, flows: { ...body.flows, totalIncomeCents: year === '2025' ? 123456789 : 987654321 } } });
    });
    await Promise.all([
      page.waitForRequest((request) => request.url().includes('/api/v1/dashboard/annual?') && new URL(request.url()).searchParams.get('year') === '2025'),
      page.getByLabel('Year', { exact: true }).fill('2025'),
    ]);
    const oldResponse = page.waitForResponse((response) => response.url().includes('/api/v1/dashboard/annual?') && new URL(response.url()).searchParams.get('year') === '2025');
    await page.getByRole('button', { name: 'Monthly' }).click();
    await expect(page.getByRole('heading', { name: 'Monthly overview' })).toBeVisible();
    releaseOld?.();
    await oldResponse;
    await expect(page.getByRole('heading', { name: 'Monthly overview' })).toBeVisible();
    await expect(page.locator('.annual-months')).toHaveCount(0);
  } finally {
    releaseOld?.();
    await context.close().catch(() => undefined);
  }
});

test('transaction pages expose the lookahead and reset when a filter changes', async ({ browser }) => {
  const context = await browser.newContext();
  try {
    const page = await signIn(context, 'he@local.example.invalid');
    const requestedOffsets: number[] = [];
    await page.route('**/api/v1/transactions?*', async (route) => {
      const url = new URL(route.request().url());
      const offset = Number(url.searchParams.get('offset'));
      requestedOffsets.push(offset);
      const count = offset === 0 ? 51 : 1;
      await route.fulfill({ json: Array.from({ length: count }, (_, index) => ({
        id: `10000000-0000-4000-8000-${String(offset + index).padStart(12, '0')}`,
        accountId: null, amountCents: 100, categoryId: null, competence: '2026-01',
        description: `Paged row ${offset + index + 1}`, dueDate: null, note: null,
        paymentMethod: null, responsibleParty: 'he', settledAt: null, status: 'paid', type: 'expense',
      })) });
    });
    await page.goto(absoluteUrl('/transactions'));
    const workspaceNav = page.locator('.transaction-workspace-nav');
    await expect(workspaceNav.getByRole('link')).toHaveCount(3);
    expect(await workspaceNav.evaluate((element) => getComputedStyle(element).gridTemplateColumns.split(' ').length)).toBe(3);
    await expect(page.getByRole('navigation', { name: 'Transaction pages' })).toContainText('Showing transactions 1 to 50');
    await page.getByRole('button', { name: 'Next page' }).click();
    await expect(page.getByRole('navigation', { name: 'Transaction pages' })).toContainText('Showing transactions 51 to 51');
    await page.getByRole('button', { name: 'Add filter' }).click();
    await page.getByRole('button', { name: 'Status', exact: true }).click();
    await page.getByLabel('Status filter').selectOption('paid');
    await expect(page.getByLabel('Status filter')).toHaveValue('paid');
    await expect(page.getByRole('navigation', { name: 'Transaction pages' })).toContainText('Showing transactions 1 to 50');
    expect(requestedOffsets).toContain(50);
    expect(requestedOffsets.at(-1)).toBe(0);
    await page.getByRole('button', { name: 'Remove filter: Status' }).click();
    await expect(page.getByLabel('Status filter')).toHaveCount(0);
    await page.getByRole('button', { name: 'Add filter' }).click();
    await expect(page.getByRole('button', { name: 'Status', exact: true })).toBeVisible();
  } finally {
    await context.close();
  }
});

test('settled transaction is shared within a household and isolated from another household', async ({ browser }) => {
  const description = `E2E household expense ${randomUUID()}`;
  const heContext = await browser.newContext();
  const sheContext = await browser.newContext();
  const otherContext = await browser.newContext();
  let hePage: Page | undefined;

  try {
    hePage = await signIn(heContext, 'he@local.example.invalid');
    await hePage.goto(absoluteUrl('/transactions'));
    await hePage.getByRole('button', { name: 'Add transaction' }).click();
    await hePage.getByLabel('Description').fill(description);
    await hePage.getByLabel('Type').selectOption('expense');
    await hePage.getByLabel('Amount (BRL)').fill('87.65');
    const transactionForm = hePage.locator('form.transaction-form');
    await transactionForm.getByLabel('Responsible party').selectOption('shared');
    await transactionForm.getByLabel('Status').selectOption('pending');
    const invalidFields = await transactionForm.locator(':invalid').evaluateAll((fields) =>
      fields.map((field) => `${(field as HTMLInputElement).name}: ${(field as HTMLInputElement).validationMessage}`));
    expect(invalidFields).toEqual([]);
    const [response] = await Promise.all([
      hePage.waitForResponse((candidate) =>
        candidate.url().includes('/api/v1/transactions') && candidate.request().method() === 'POST'),
      hePage.getByRole('button', { name: 'Save transaction' }).click(),
    ]);
    expect(response.status(), `request=${response.request().postData()}; response=${await response.text()}`).toBe(201);

    const heRow = hePage.getByRole('row', { name: new RegExp(description) });
    await expect(heRow).toBeVisible();
    await heRow.getByRole('button', { name: 'Settle' }).click();
    await expect(heRow.getByText('paid')).toBeVisible();

    const shePage = await signIn(sheContext, 'she@local.example.invalid');
    await shePage.goto(absoluteUrl('/transactions'));
    await expect(shePage.getByRole('row', { name: new RegExp(description) })).toContainText('paid');

    const otherPage = await signIn(otherContext, 'other@local.example.invalid');
    await otherPage.goto(absoluteUrl('/transactions'));
    await expect(otherPage.getByRole('row', { name: new RegExp(description) })).toHaveCount(0);
  } finally {
    if (hePage !== undefined && !hePage.isClosed()) {
      const row = hePage.getByRole('row', { name: new RegExp(description) });
      if (await row.count().catch(() => 0) > 0) {
        hePage.once('dialog', (dialog) => dialog.accept());
        await row.getByRole('button', { name: 'Remove' }).click();
        await expect(row).toHaveCount(0);
      }
    }
    await Promise.all([heContext.close(), sheContext.close(), otherContext.close()].map((closing) => closing.catch(() => undefined)));
  }
});

test('transfer description keeps focus while typing', async ({ browser }) => {
  const context = await browser.newContext();
  try {
    const page = await signIn(context, 'he@local.example.invalid');
    await page.goto(absoluteUrl('/accounts'));
    await page.getByRole('button', { name: 'New transfer' }).click();
    const description = page.getByLabel('Description');
    await description.pressSequentially('Transfer between family accounts');
    await expect(description).toHaveValue('Transfer between family accounts');
  } finally {
    await context.close();
  }
});
