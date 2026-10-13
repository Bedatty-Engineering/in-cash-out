import { expect, test } from '@playwright/test';

test('requests a recovery link without exposing account existence', async ({ page }) => {
  await page.route('**/api/auth/recover', async (route) => {
    await route.fulfill({ status: 202, contentType: 'application/json', body: JSON.stringify({ accepted: true }) });
  });

  await page.goto('/forgot-password');
  await page.getByLabel('Email address').fill('member@example.invalid');
  await page.getByRole('button', { name: 'Send recovery link' }).click();

  await expect(page.getByRole('status')).toContainText('If this email belongs to an account');
  await expect(page.getByRole('link', { name: 'Open local Mailpit' })).toHaveAttribute('href', 'http://localhost:8025');
});

test('accepts a recovery token from the URL fragment and removes it before submitting a new password', async ({ page }) => {
  let receivedBody: { readonly accessToken?: string; readonly password?: string } | undefined;
  await page.route('**/api/auth/password', async (route) => {
    receivedBody = route.request().postDataJSON() as typeof receivedBody;
    await route.fulfill({ status: 204 });
  });

  await page.goto('/reset-password#access_token=synthetic-recovery-token&type=recovery');
  await expect(page).toHaveURL(/\/reset-password$/);
  await page.getByLabel('New password', { exact: true }).fill('synthetic-new-password');
  await page.getByLabel('Confirm new password', { exact: true }).fill('synthetic-new-password');
  await page.getByRole('button', { name: 'Save new password' }).click();

  await expect(page.getByRole('status')).toContainText('Your password has been updated');
  expect(receivedBody).toEqual({ accessToken: 'synthetic-recovery-token', password: 'synthetic-new-password' });
  expect(page.url()).not.toContain('synthetic-recovery-token');
});

test('offers a fresh recovery request when the token has expired', async ({ page }) => {
  await page.route('**/api/auth/password', async (route) => {
    await route.fulfill({ status: 401, contentType: 'application/problem+json', body: JSON.stringify({ title: 'Recovery link is invalid or expired' }) });
  });

  await page.goto('/reset-password#access_token=expired-synthetic-token&type=recovery');
  await page.getByLabel('New password', { exact: true }).fill('synthetic-new-password');
  await page.getByLabel('Confirm new password', { exact: true }).fill('synthetic-new-password');
  await page.getByRole('button', { name: 'Save new password' }).click();
  await page.getByRole('link', { name: 'Request another link' }).click();

  await expect(page).toHaveURL(/\/forgot-password$/);
  await expect(page.getByRole('heading', { name: 'Recover your password' })).toBeVisible();
});
