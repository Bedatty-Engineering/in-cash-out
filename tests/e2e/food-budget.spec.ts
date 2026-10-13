import { expect, test, type BrowserContext, type Page } from '@playwright/test';

const password = process.env['LOCAL_SEED_PASSWORD'];
if (password === undefined || password.length === 0) {
  throw new Error('LOCAL_SEED_PASSWORD must be provided by the local environment');
}

async function signIn(context: BrowserContext, email: string): Promise<Page> {
  const page = await context.newPage();
  await page.goto('/login');
  await page.getByLabel('Email address').fill(email);
  await page.getByLabel('Password').fill(password);
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page).toHaveURL(/\/dashboard$/);
  return page;
}

test('Food budget navigation is responsive and limit editing is administrator-only', async ({ browser }) => {
  const administratorContext = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const memberContext = await browser.newContext({ viewport: { width: 390, height: 844 } });
  try {
    const administrator = await signIn(administratorContext, 'he@local.example.invalid');
    await administrator.goto('/food');
    await expect(administrator).toHaveURL(/\/household\?section=food$/);
    await expect(administrator.getByRole('button', { name: 'Food', exact: true })).toHaveAttribute('aria-pressed', 'true');
    await expect(administrator.getByRole('heading', { name: 'Food', exact: true })).toBeVisible();
    await expect(administrator.getByRole('heading', { name: 'Budget alerts' })).toHaveCount(0);
    const foodRefresh = administrator.locator('.food-section-heading .refresh-icon-button');
    const addFoodBenefit = administrator.getByRole('button', { name: 'Add food benefit' });
    await expect(foodRefresh).toBeVisible();
    await expect(administrator.locator('.food-section-heading input[type="month"]')).toHaveCount(0);
    const [actionGroupBox, sourceCardBox] = await Promise.all([
      administrator.locator('.food-period-actions').boundingBox(),
      administrator.locator('.food-overview').boundingBox(),
    ]);
    expect(actionGroupBox).not.toBeNull();
    expect(sourceCardBox).not.toBeNull();
    expect(Math.abs(actionGroupBox!.x + actionGroupBox!.width - sourceCardBox!.x - sourceCardBox!.width)).toBeLessThanOrEqual(2);
    await expect(administrator.locator('.food-overview-header')).toHaveCount(0);
    await expect(administrator.locator('.food-metrics')).toHaveCount(0);
    await expect(administrator.getByRole('textbox', { name: 'Food benefit name' })).toBeHidden();
    await addFoodBenefit.click();
    await expect(administrator.getByRole('textbox', { name: 'Food benefit name' })).toBeVisible();
    const benefitOwner = administrator.getByLabel('Belongs to');
    await expect(benefitOwner).toBeVisible();
    await expect(benefitOwner.locator('option')).toHaveCount(3);
    await benefitOwner.selectOption('she');
    await addFoodBenefit.click();
    await expect(administrator.getByRole('textbox', { name: 'Food benefit name' })).toBeHidden();
    const firstFoodSource = administrator.locator('.food-source-list details').first();
    await expect(firstFoodSource.locator('p')).toBeHidden();
    await firstFoodSource.locator('summary').first().click();
    await expect(firstFoodSource.locator('p')).toBeVisible();
    await expect(firstFoodSource.getByRole('button', { name: 'Edit general' })).toBeVisible();
    await expect(firstFoodSource.getByText('More actions')).toBeVisible();
    const forecastToggle = firstFoodSource.getByRole('button', { name: 'Monthly forecast' });
    await expect(forecastToggle).toBeVisible();
    await forecastToggle.click();
    await expect(firstFoodSource.getByRole('heading', { name: /This year/ })).toBeVisible();
    const nextYearToggle = firstFoodSource.getByRole('button', { name: /Show next year forecast/ });
    await expect(nextYearToggle).toBeVisible();
    await nextYearToggle.click();
    await expect(firstFoodSource.getByText(/January 2027/)).toBeVisible();
    const monthEditor = firstFoodSource.getByRole('button', { name: 'Edit month' }).first();
    await monthEditor.click();
    const monthAmount = firstFoodSource.getByLabel('Amount for this month');
    await expect(monthAmount).toBeVisible();
    await expect(monthAmount).toHaveCSS('background-color', 'rgb(9, 24, 49)');
    await monthAmount.focus();
    await expect(monthAmount).toHaveCSS('background-color', 'rgb(9, 24, 49)');
    await expect(monthAmount).toHaveCSS('border-top-color', 'rgb(86, 226, 234)');
    await firstFoodSource.getByRole('button', { name: 'Cancel', exact: true }).click();
    expect(await administrator.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);

    const member = await signIn(memberContext, 'she@local.example.invalid');
    await member.goto('/food');
    await expect(member).toHaveURL(/\/household\?section=food$/);
    await expect(member.getByRole('button', { name: 'Food', exact: true })).toHaveAttribute('aria-pressed', 'true');
    await expect(member.getByRole('heading', { name: 'Food', exact: true })).toBeVisible();
    await expect(member.getByRole('heading', { name: 'Budget alerts' })).toHaveCount(0);
    await expect(member.getByRole('textbox', { name: 'Food benefit name' })).toHaveCount(0);
    const monthlyLimitLabels = member.getByText(/Monthly limit/);
    await expect(monthlyLimitLabels).toHaveCount(1);
    await expect(monthlyLimitLabels.first()).toBeVisible();
    expect(await member.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  } finally {
    await Promise.all([administratorContext.close(), memberContext.close()]);
  }
});
