import { expect, test } from '@playwright/test';

const password = process.env['LOCAL_SEED_PASSWORD'];
if (!password) throw new Error('LOCAL_SEED_PASSWORD must be provided by the local environment');

test('investment opening, contribution, valuation, withdrawal, audit, and reversal at 390px', async ({ browser }, testInfo) => {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const page = await context.newPage();
  const accountId = '20000000-0000-4000-8000-000000000001';
  const movementId = '30000000-0000-4000-8000-000000000001';
  let opening: { asOfDate: string; balanceCents: number } | null = null;
  let movement: Record<string, unknown> | null = null;
  try {
    await page.goto('/login');
    await page.getByLabel('Email address').fill('he@local.example.invalid');
    await page.getByLabel('Password').fill(password);
    await page.getByRole('button', { name: 'Sign in' }).click();
    await expect(page).toHaveURL(/\/dashboard$/);
    await page.route('**/api/v1/accounts?**', async (route) => route.fulfill({ json: [{ id: accountId, name: 'Checking', active: true }] }));
    await page.route('**/api/v1/investments**', async (route) => {
      const request = route.request();
      const path = new URL(request.url()).pathname;
      const body = request.method() === 'POST' ? request.postDataJSON() as Record<string, unknown> : null;
      if (path.endsWith('/opening') && body) { opening = { asOfDate: String(body['asOfDate']), balanceCents: Number(body['balanceCents']) }; await route.fulfill({ status: 201, json: opening }); return; }
      if (path.endsWith('/movements') && body) { movement = { ...body, id: movementId, investmentName: body['investmentName'] ?? null, accountName: body['kind'] === 'valuation_adjustment' ? null : 'Checking', accountImpactCents: body['kind'] === 'contribution' ? -Number(body['amountCents']) : body['kind'] === 'withdrawal' ? Number(body['amountCents']) : 0, status: 'completed', reversalReason: null }; await route.fulfill({ status: 201, json: movement }); return; }
      if (path.endsWith('/reverse') && body) { movement = { ...movement, status: 'reversed', reversalReason: body['reason'], accountImpactCents: 0 }; await route.fulfill({ json: { id: movementId, status: 'reversed', reason: body['reason'] } }); return; }
      if (path.endsWith('/audit')) { await route.fulfill({ json: { items: [{ id: '40000000-0000-4000-8000-000000000001', action: 'INSERT', actor_user_id: 'user-1', created_at: '2026-09-28T12:00:00Z', previous_state: null, subsequent_state: movement }], nextCursor: null } }); return; }
      await route.fulfill({ json: { opening, balanceCents: opening === null ? null : opening.balanceCents + (movement?.['status'] === 'completed' ? Number(movement['amountCents']) : 0), items: movement ? [movement] : [], nextCursor: null } });
    });
    await page.goto('/investments');
    await expect(page.getByRole('link', { name: 'Investments' })).toHaveAttribute('aria-current', 'page');
    await expect(page.getByRole('heading', { name: 'Opening snapshot' })).toBeVisible();
    await page.getByLabel('As-of date').fill('2020-01-01');
    await page.getByLabel('Opening balance (BRL)').fill('100.00');
    await page.getByRole('button', { name: 'Save opening snapshot' }).click();
    await expect(page.getByRole('heading', { name: 'Add an actual movement' })).toBeVisible();
    await expect(page.getByLabel('Movement date')).toHaveAttribute('min', '2020-01-02');
    await page.getByLabel('Investment or product name').fill('Treasury bond');
    await page.getByLabel('Amount (BRL)').fill('12.34');
    await page.getByLabel('Source account').selectOption(accountId);
    await page.getByLabel('Reason', { exact: true }).fill('Monthly contribution');
    await page.getByRole('button', { name: 'Save movement' }).click();
    await expect(page.getByText('Treasury bond')).toBeVisible();
    await expect(page.getByText('Monthly contribution')).toBeVisible();
    await page.screenshot({ path: testInfo.outputPath('investments-mobile.png'), fullPage: true });
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.screenshot({ path: testInfo.outputPath('investments-desktop.png'), fullPage: true });
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    await page.setViewportSize({ width: 390, height: 844 });
    await page.getByRole('button', { name: 'Audit' }).click();
    await expect(page.getByText('user-1')).toBeVisible();
    await expect(page.getByText('Created', { exact: true })).toBeVisible();
    await page.getByRole('button', { name: 'Reverse' }).click();
    await page.getByLabel('Reason for reversal').fill('Duplicate entry');
    await page.getByRole('button', { name: 'Confirm reversal' }).click();
    await expect(page.getByText('Duplicate entry')).toBeVisible();
    await expect(page.getByText(/· Reversed$/)).toBeVisible();
    await expect(page.getByRole('listitem').filter({ hasText: 'Treasury bond' })).toContainText('+R$12.34');
    await page.getByLabel('Movement type').selectOption('valuation_adjustment');
    await expect(page.getByLabel('Source account')).toHaveCount(0);
    await expect(page.getByText('A valuation adjustment changes the investment balance without moving money in an account.')).toBeVisible();
    await page.getByLabel('Movement type').selectOption('withdrawal');
    await expect(page.getByLabel('Destination account')).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  } finally { await context.close(); }
});
