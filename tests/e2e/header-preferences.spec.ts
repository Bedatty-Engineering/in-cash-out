import { expect, test } from '@playwright/test';

const seedPassword = process.env['LOCAL_SEED_PASSWORD'];
if (seedPassword === undefined || seedPassword.length === 0) {
  throw new Error('LOCAL_SEED_PASSWORD must be provided by the local environment');
}

test('profile menu and language switch are available throughout the app', async ({ page }) => {
  await page.goto('/login');
  await page.getByLabel('Email address').fill('he@local.example.invalid');
  await page.getByLabel('Password').fill(seedPassword);
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page).toHaveURL(/\/dashboard$/);

  const brand = page.getByRole('link', { name: 'in-cash-out home' });
  await expect(brand.getByText('in-cash-out', { exact: true })).toBeVisible();
  await expect(page.getByText('Sample Shared Household', { exact: true })).toHaveCount(0);
  const navBox = await page.getByRole('navigation', { name: 'Main navigation' }).boundingBox();
  const preferencesBox = await page.locator('.header-preferences').boundingBox();
  expect(navBox).not.toBeNull();
  expect(preferencesBox).not.toBeNull();
  expect(preferencesBox!.x).toBeGreaterThan(navBox!.x + navBox!.width / 2);
  const activeLink = page.locator('.primary-nav a[aria-current="page"]');
  const inactiveLink = page.locator('.primary-nav a:not([aria-current="page"])').first();
  const activeStyles = await activeLink.evaluate((link) => {
    const active = getComputedStyle(link);
    const inactive = getComputedStyle(link.parentElement!.querySelector('a:not([aria-current="page"])')!);
    return {
      activeColor: active.color,
      activeBackground: active.backgroundColor,
      inactiveColor: inactive.color,
      underlineWidth: active.borderBottomWidth,
      underlineColor: active.borderBottomColor,
    };
  });
  expect(activeStyles.activeBackground).toBe('rgba(0, 0, 0, 0)');
  expect(activeStyles.activeColor).toBe(activeStyles.inactiveColor);
  expect(activeStyles.underlineWidth).toBe('3px');
  expect(activeStyles.underlineColor).not.toBe('rgba(0, 0, 0, 0)');
  await expect(inactiveLink).toBeVisible();

  await page.locator('.user-menu > summary').click();
  const displayName = await page.locator('.user-menu-name').textContent();
  expect(displayName).not.toBeNull();
  expect(displayName).not.toContain('@');
  await expect(page.getByRole('button', { name: 'Sign out' })).toBeVisible();

  await page.getByRole('button', { name: 'Switch to Brazilian Portuguese' }).click();
  await expect(page.locator('html')).toHaveAttribute('lang', 'pt-BR');
  await expect(page.getByRole('heading', { name: 'Visão mensal' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Painel' })).toHaveAttribute('aria-current', 'page');

  await page.getByRole('link', { name: 'Transações' }).click();
  await expect(page.getByRole('heading', { name: 'Transações', exact: true })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Transações' })).toHaveAttribute('aria-current', 'page');
  await expect(page.getByText('Período', { exact: true })).toBeVisible();
  await page.getByRole('link', { name: 'Renda', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Renda', exact: true })).toBeVisible();
  await page.getByRole('link', { name: 'Alimentação', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Alimentação', exact: true })).toBeVisible();
  await expect(page.getByLabel('Mês de competência')).toBeVisible();

  await page.reload();
  await expect(page.getByRole('heading', { name: 'Alimentação', exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Mudar para inglês' }).click();
  await expect(page.locator('html')).toHaveAttribute('lang', 'en');
  await expect(page.getByRole('heading', { name: 'Food', exact: true })).toBeVisible();
});
