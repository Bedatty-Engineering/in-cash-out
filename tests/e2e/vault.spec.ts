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

test('Vault records a planned movement and keeps its cancellation visible in history', async ({ browser }) => {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const description = `E2E reserve movement ${randomUUID()}`;
  try {
    const page = await signIn(context);
    await page.goto('/vault');
    await expect(page.getByRole('heading', { name: 'Vault balance' })).toBeVisible();
    await page.getByLabel('Description').fill(description);
    await page.getByLabel('Direction').selectOption('contribution');
    await page.getByLabel('Amount (BRL)').fill('23.45');
    await page.getByLabel('Status').selectOption('planned');
    const [response] = await Promise.all([
      page.waitForResponse((candidate) => candidate.url().includes('/api/v1/vault') && candidate.request().method() === 'POST'),
      page.getByRole('button', { name: 'Save movement' }).click(),
    ]);
    expect(response.status()).toBe(201);
    const movement = page.locator('.vault-movement').filter({ hasText: description });
    await expect(movement).toContainText('planned');
    await expect(movement.locator('.vault-movement-footer')).toContainText('0.00');
    await movement.getByRole('button', { name: 'Cancel' }).click();
    await expect(movement).toContainText('cancelled');
    await movement.getByText('Audit', { exact: true }).click();
    await expect(movement.locator('.vault-audit')).toContainText('insert');
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  } finally {
    await context.close();
  }
});
