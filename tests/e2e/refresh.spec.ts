import { expect, test } from '@playwright/test';

const password = process.env['LOCAL_SEED_PASSWORD'];
if (password === undefined || password.length === 0) {
  throw new Error('LOCAL_SEED_PASSWORD must be provided by the local environment');
}

test('refresh control reloads the active view manually and every five minutes', async ({ page }) => {
  await page.clock.install();
  let transactionRequests = 0;
  await page.route('**/api/v1/transactions?*', async (route) => {
    transactionRequests += 1;
    await route.fulfill({ contentType: 'application/json', body: '[]' });
  });
  await page.goto('/login');
  await page.getByLabel('Email address').fill('he@local.example.invalid');
  await page.getByLabel('Password').fill(password);
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page).toHaveURL(/\/dashboard$/);
  await page.getByRole('link', { name: 'Transactions', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Transactions', exact: true })).toBeVisible();
  await expect.poll(() => transactionRequests).toBe(1);

  await page.getByRole('button', { name: 'Refresh' }).click();
  await expect.poll(() => transactionRequests).toBe(2);

  await page.clock.fastForward(5 * 60 * 1000);
  await expect.poll(() => transactionRequests).toBe(3);
});
