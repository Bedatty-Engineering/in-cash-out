import { randomUUID } from 'node:crypto';

import { expect, test, type BrowserContext, type Page } from '@playwright/test';

const password = process.env['LOCAL_SEED_PASSWORD'];
if (password === undefined || password.length === 0) throw new Error('LOCAL_SEED_PASSWORD must be provided by the local environment');

async function signIn(context: BrowserContext): Promise<Page> {
  const page = await context.newPage();
  await page.goto('/login');
  await page.getByLabel('Email address').fill('he@local.example.invalid');
  await page.getByLabel('Password').fill(password);
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page).toHaveURL(/\/dashboard$/);
  return page;
}

test('Loans records, reverses, and cancels an actual receivable with visible history', async ({ browser }) => {
  const context: BrowserContext = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const suffix = randomUUID();
  const description = `E2E Fund Pix advance ${suffix}`;
  const counterparty = `Sample counterparty ${suffix}`;
  const reversalReason = `E2E repayment correction ${suffix}`;
  const cancellationReason = `E2E receivable closed ${suffix}`;

  try {
    const page = await signIn(context);
    await page.goto('/loans');
    await expect(page.getByRole('heading', { name: 'Loans & repayments', exact: true })).toBeVisible();

    await page.getByLabel('Description').fill(description);
    await page.getByLabel('Counterparty name').fill(counterparty);
    await page.getByLabel('Principal (BRL)').fill('125.00');
    await page.getByLabel('Advance date').fill('2026-09-27');
    await page.getByLabel('Due date').fill('2026-10-27');
    await page.getByLabel('Source financial account').selectOption({ label: 'Sample Checking Account' });
    const [advanceResponse] = await Promise.all([
      page.waitForResponse((response) => response.url().includes('/api/v1/fund-pix') && response.request().method() === 'POST'),
      page.getByRole('button', { name: 'Record advance' }).click(),
    ]);
    expect(advanceResponse.status()).toBe(201);
    const advance = await advanceResponse.json() as { readonly id: string };

    const receivable = page.locator('.fund-pix-advance').filter({ hasText: description });
    await expect(receivable).toContainText(counterparty);
    await expect(receivable.locator('.fund-pix-amounts')).toContainText(/125[,.]00/);
    await expect(receivable.locator('.status-pill')).toHaveText('open');

    await receivable.getByRole('button', { name: 'Record repayment' }).click();
    await receivable.getByLabel('Amount received (BRL)').fill('45.00');
    await receivable.getByLabel('Received date').fill('2026-09-27');
    await receivable.getByLabel('Destination financial account').selectOption({ label: 'Sample Checking Account' });
    const [repaymentResponse] = await Promise.all([
      page.waitForResponse((response) => response.url().includes('/repayments') && response.request().method() === 'POST'),
      receivable.getByRole('button', { name: 'Record received repayment' }).click(),
    ]);
    expect(repaymentResponse.status()).toBe(201);
    await expect(receivable.locator('.fund-pix-amounts')).toContainText(/80[,.]00/);
    await expect(receivable.locator('.status-pill')).toHaveText('partially repaid');
    await expect(receivable.getByRole('list', { name: `Repayment history for ${description}` })).toContainText(/45[,.]00/);

    await receivable.getByRole('button', { name: 'Reverse' }).click();
    await receivable.getByLabel('Reason for reversal').fill(reversalReason);
    const [reversalResponse] = await Promise.all([
      page.waitForResponse((response) => response.url().endsWith('/reverse') && response.request().method() === 'POST'),
      receivable.getByRole('button', { name: 'Confirm reversal' }).click(),
    ]);
    expect(reversalResponse.status()).toBe(200);
    await expect(receivable.locator('.fund-pix-amounts')).toContainText(/125[,.]00/);
    await expect(receivable.locator('.status-pill')).toHaveText('open');
    await expect(receivable.getByRole('list', { name: `Repayment history for ${description}` })).toContainText('Reversed');
    await expect(receivable.getByRole('list', { name: `Repayment history for ${description}` })).toContainText(reversalReason);

    await receivable.getByRole('button', { name: 'Cancel receivable' }).click();
    await receivable.getByLabel('Reason for cancellation').fill(cancellationReason);
    const [cancellationResponse] = await Promise.all([
      page.waitForResponse((response) => response.url().endsWith('/cancel') && response.request().method() === 'POST'),
      receivable.getByRole('button', { name: 'Confirm cancellation' }).click(),
    ]);
    expect(cancellationResponse.status()).toBe(200);
    await expect(receivable.locator('.status-pill')).toHaveText('cancelled');
    await expect(receivable.getByRole('list', { name: `Repayment history for ${description}` })).toContainText('Reversed');

    await receivable.getByText('Audit history').click();
    await expect(receivable.locator('.installment-audit')).toContainText('insert');
    await expect(receivable.locator('.installment-audit')).toContainText('cancel');
    const audit = await page.evaluate(async ({ householdId, advanceId, cancellationReason }) => {
      const response = await fetch(`/api/v1/fund-pix/${advanceId}/audit?householdId=${householdId}&limit=20`);
      return { body: await response.json() as { readonly items: readonly { readonly subsequent_state: unknown }[] }, cancellationReason };
    }, { householdId: '00000000-0000-4000-8000-000000000001', advanceId: advance.id, cancellationReason });
    expect(audit.body.items.some((event) => JSON.stringify(event.subsequent_state).includes(audit.cancellationReason))).toBe(true);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  } finally {
    await context.close();
  }
});
