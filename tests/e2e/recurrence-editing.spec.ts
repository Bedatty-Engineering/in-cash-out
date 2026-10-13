import { expect, test, type BrowserContext, type Page } from '@playwright/test';

const password = process.env['LOCAL_SEED_PASSWORD'];
if (password === undefined || password.length === 0) {
  throw new Error('LOCAL_SEED_PASSWORD must be provided by the local environment');
}

const ruleId = '30000000-0000-4000-8000-000000000001';
const firstOccurrenceId = '30000000-0000-4000-8000-000000000002';
const secondOccurrenceId = '30000000-0000-4000-8000-000000000003';
const editedOccurrenceId = '30000000-0000-4000-8000-000000000008';
const unlistedPlannedOccurrenceId = '30000000-0000-4000-8000-000000000014';
const memberId = '30000000-0000-4000-8000-000000000009';

async function signIn(context: BrowserContext): Promise<Page> {
  const page = await context.newPage();
  await page.goto('/login');
  await page.getByLabel('Email address').fill('he@local.example.invalid');
  await page.getByLabel('Password').fill(password);
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page).toHaveURL(/\/dashboard$/);
  return page;
}

async function mockRecurrenceApi(page: Page, updates: unknown[], historyRequests: string[], auditRequests: string[], deletions: string[] = []) {
  const history = Array.from({ length: 21 }, (_, index) => {
    const statuses = ['planned', 'pending', 'paid', 'cancelled'] as const;
    const status = statuses[index % statuses.length] ?? 'planned';
    const id = index === 0 ? firstOccurrenceId
      : index === 1 ? editedOccurrenceId
        : index === 2 ? secondOccurrenceId
          : `30000000-0000-4000-8000-${String(index + 2).padStart(12, '0')}`;
    const dueDate = index === 1 ? '2026-11-15' : new Date(Date.UTC(2026, index, 15)).toISOString().slice(0, 10);
    const individuallyEdited = index === 1;
    const cancelled = status === 'cancelled';
    return {
      id,
      occurrenceDate: dueDate,
      dueDate,
      status,
      amountCents: 12500,
      accountingPeriod: dueDate.slice(0, 7),
      individuallyEdited,
      individuallyEditedAt: individuallyEdited ? '2026-09-25T10:00:00.000Z' : null,
      responsibleParty: 'shared',
      cancelledAt: cancelled ? '2026-09-25T11:00:00.000Z' : null,
      cancelledByUserId: cancelled ? memberId : null,
      cancellationReasonCode: cancelled ? 'superseded_by_recurrence_change' : null,
      previousRuleSnapshot: cancelled
        ? index === 7 ? { startDate: '2026-01-31' } : { intervalUnit: 'month', intervalCount: 1, startDate: '2026-01-31' }
        : null,
      isDeleted: false,
      transactionDescription: individuallyEdited ? 'Sample individual adjustment' : `Sample ${status} occurrence ${index + 1}`,
      createdAt: '2026-09-25T09:00:00.000Z',
      updatedAt: individuallyEdited ? '2026-09-25T10:00:00.000Z' : '2026-09-25T09:00:00.000Z',
    };
  });
  const auditEventsByOccurrence: Record<string, readonly Record<string, unknown>[]> = {
    [editedOccurrenceId]: [{
        id: '30000000-0000-4000-8000-000000000010',
        entityType: 'transactions', action: 'UPDATE', actorUserId: memberId,
        createdAt: '2026-09-25T10:00:00.000Z',
        previousState: { description: 'Sample recurring expense', amount_cents: 12500, accounting_period: '2026-11-01' },
        subsequentState: { description: 'Sample individual adjustment', amount_cents: 15000, accounting_period: '2035-04-01' },
      }, ...Array.from({ length: 20 }, (_, index) => ({
        id: `30000000-0000-4000-8001-${String(index + 1).padStart(12, '0')}`,
        entityType: 'recurrence_occurrences', action: 'UPDATE', actorUserId: memberId,
        createdAt: `2026-09-25T10:${String(index + 1).padStart(2, '0')}:00.000Z`,
        previousState: null, subsequentState: null,
      }))],
    [history[3]?.id ?? '']: [{
        id: '30000000-0000-4000-8000-000000000011',
        entityType: 'recurrence_occurrences', action: 'UPDATE', actorUserId: memberId,
        createdAt: '2026-09-25T11:00:00.000Z', previousState: { cancellation_reason_code: null },
        subsequentState: { cancellation_reason_code: 'superseded_by_recurrence_change' },
      }],
  };
  await page.route('**/api/v1/recurrences**', async (route) => {
    if (route.request().method() === 'GET') {
      const url = new URL(route.request().url());
      const auditMatch = url.pathname.match(/\/recurrences\/([^/]+)\/occurrences\/([^/]+)\/audit$/);
      if (auditMatch !== null) {
        auditRequests.push(url.toString());
        const occurrenceId = auditMatch[2] ?? '';
        if (occurrenceId === firstOccurrenceId && auditRequests.filter((request) => new URL(request).pathname.endsWith(`/${firstOccurrenceId}/audit`)).length === 1) {
          await new Promise<void>((resolve) => setTimeout(resolve, 100));
          await route.fulfill({ contentType: 'application/json', body: '{invalid-json' });
          return;
        }
        const events = auditEventsByOccurrence[occurrenceId] ?? [];
        const limit = Number(url.searchParams.get('limit') ?? 20);
        const cursorId = url.searchParams.get('cursorId');
        const cursorIndex = cursorId === null ? -1 : events.findIndex((event) => event['id'] === cursorId);
        const startIndex = cursorIndex + 1;
        const items = events.slice(startIndex, startIndex + limit);
        const last = items.at(-1);
        const nextCursor = startIndex + items.length < events.length && last !== undefined
          ? { createdAt: last['createdAt'], id: last['id'] }
          : null;
        await route.fulfill({ contentType: 'application/json', body: JSON.stringify({ items, nextCursor }) });
        return;
      }
      if (url.pathname.endsWith('/occurrences')) {
        historyRequests.push(url.toString());
        const limit = Number(url.searchParams.get('limit') ?? 20);
        const cursorDate = url.searchParams.get('cursorDate');
        const cursorId = url.searchParams.get('cursorId');
        const cursorIndex = cursorDate === null || cursorId === null
          ? -1
          : history.findIndex((item) => item.occurrenceDate === cursorDate && item.id === cursorId);
        const startIndex = cursorIndex + 1;
        const items = history.slice(startIndex, startIndex + limit);
        const lastItem = items.at(-1);
        const nextCursor = startIndex + items.length < history.length && lastItem !== undefined
          ? { occurrenceDate: lastItem.occurrenceDate, id: lastItem.id }
          : null;
        await route.fulfill({ contentType: 'application/json', body: JSON.stringify({ items, nextCursor }) });
        return;
      }
      await route.fulfill({
        contentType: 'application/json',
        body: JSON.stringify([{
          id: ruleId,
          description: 'Sample monthly expense',
          transactionType: 'expense',
          responsibleParty: 'shared',
          amountCents: 12500,
          amountMode: 'fixed',
          intervalUnit: 'month',
          intervalCount: 1,
          dueDay: 31,
          startDate: '2026-01-31',
          endDate: null,
          status: 'active',
          editableOccurrences: [
            { id: firstOccurrenceId, dueDate: '2026-10-31', status: 'planned', accountingPeriod: '2026-10',
              description: 'Sample recurring expense', amountCents: 12500, responsibleParty: 'shared' },
            { id: editedOccurrenceId, dueDate: '2026-11-15', status: 'pending', accountingPeriod: '2026-11',
              description: 'Sample individual adjustment', amountCents: 15000, responsibleParty: 'shared' },
            { id: secondOccurrenceId, dueDate: '2026-11-30', status: 'pending', accountingPeriod: '2026-11',
              description: 'Sample recurring expense', amountCents: 12500, responsibleParty: 'shared' },
            { id: '30000000-0000-4000-8000-000000000022', dueDate: '2027-12-31', status: 'planned', accountingPeriod: '2027-12',
              description: 'Sample December 2027', amountCents: 12500, responsibleParty: 'shared' },
          ],
        }]),
      });
      return;
    }
    if (route.request().method() === 'PATCH') updates.push(route.request().postDataJSON());
    if (route.request().method() === 'DELETE') {
      deletions.push(route.request().url());
      await route.fulfill({ status: 204, body: '' });
      return;
    }
    await route.fulfill({ contentType: 'application/json', body: JSON.stringify({ id: ruleId, status: 'active' }) });
  });
}

test('recurrence editing explicitly scopes changes to one occurrence or the series', async ({ browser }) => {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const updates: unknown[] = [];
  const historyRequests: string[] = [];
  const auditRequests: string[] = [];
  try {
    const page = await signIn(context);
    await mockRecurrenceApi(page, updates, historyRequests, auditRequests);
    await page.goto('/recurrences');
    await expect(page.getByText('Sample monthly expense', { exact: true })).toBeVisible();
    const nextYearForecastToggle = page.getByRole('button', { name: /Show next year forecasts.*2027/ });
    await expect(nextYearForecastToggle).toHaveAttribute('aria-expanded', 'false');
    await expect(page.getByText('Sample December 2027')).toHaveCount(0);
    await nextYearForecastToggle.click();
    await expect(page.getByText('Sample December 2027')).toBeVisible();
    await expect(page.getByRole('button', { name: /Hide next year forecasts.*2027/ })).toHaveAttribute('aria-expanded', 'true');
    await page.getByRole('button', { name: /Hide next year forecasts.*2027/ }).click();
    await expect(page.getByText('Sample December 2027')).toHaveCount(0);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    const history = page.locator('article.resource-row').first().locator('details.recurrence-history');
    await expect(history).toHaveCount(1);
    expect(historyRequests).toHaveLength(0);
    await history.locator(':scope > summary').click();
    await expect.poll(() => historyRequests.length).toBe(1);
    const firstHistoryUrl = new URL(historyRequests[0] ?? 'http://local.invalid');
    expect(firstHistoryUrl.searchParams.get('limit')).toBe('20');
    expect(firstHistoryUrl.searchParams.get('cursorDate')).toBeNull();
    await expect(history.locator('.status-planned')).toHaveCount(5);
    await expect(history.locator('.status-pending')).toHaveCount(5);
    await expect(history.locator('.status-paid')).toHaveCount(5);
    await expect(history.locator('.status-cancelled')).toHaveCount(5);
    const overduePendingRow = history.locator('.occurrence-history-item').filter({ hasText: 'Sample pending occurrence 6' });
    await expect(overduePendingRow.getByRole('button', { name: 'Edit this occurrence' })).toBeVisible();
    await expect(history.locator('.status-paid').first().locator('..').getByRole('button', { name: 'Edit this occurrence' })).toHaveCount(0);
    await expect(history.getByText('Edited individually')).toBeVisible();
    await expect(history.locator('.occurrence-history-note').filter({ hasText: 'Schedule changed' })).toHaveCount(5);
    const unlistedPlannedRow = history.locator('.occurrence-history-item').filter({ hasText: 'Sample planned occurrence 13' });
    await expect(unlistedPlannedRow.getByRole('button', { name: 'Edit this occurrence' })).toBeVisible();
    await unlistedPlannedRow.getByRole('button', { name: 'Edit this occurrence' }).click();
    const unlistedEditor = page.locator('article.resource-row').first();
    await expect(unlistedEditor.getByLabel('Occurrence', { exact: true })).toHaveValue(unlistedPlannedOccurrenceId);
    await expect(unlistedEditor.getByLabel('Description')).toHaveValue('Sample planned occurrence 13');
    await unlistedEditor.getByRole('button', { name: 'Discard' }).click();
    await history.locator(':scope > summary').click();
    const editedHistoryRow = history.locator('.occurrence-history-item').filter({ hasText: 'Sample individual adjustment' });
    const editedAudit = editedHistoryRow.locator('details.occurrence-audit');
    expect(auditRequests).toHaveLength(0);
    await editedAudit.locator(':scope > summary').click();
    await expect.poll(() => auditRequests.length).toBe(1);
    const firstAuditUrl = new URL(auditRequests[0] ?? 'http://local.invalid');
    expect(firstAuditUrl.searchParams.get('limit')).toBe('20');
    await expect(editedAudit.getByText('Transaction · Updated').first()).toBeVisible();
    await expect(editedAudit.getByText('Sep 25, 2026').first()).toBeVisible();
    await expect(editedAudit.getByText('Member …0009').first()).toBeVisible();
    await expect(editedAudit.getByText('Description: Sample recurring expense → Sample individual adjustment').first()).toBeVisible();
    await expect(editedAudit.getByText('Amount: R$ 125.00 → R$ 150.00').first()).toBeVisible();
    await expect(editedAudit.getByText('Accounting period: November 2026 → April 2035').first()).toBeVisible();
    await editedAudit.getByRole('button', { name: 'Load more audit events' }).click();
    await expect.poll(() => auditRequests.length).toBe(2);
    expect(new URL(auditRequests[1] ?? 'http://local.invalid').searchParams.get('cursorId')).toBe('30000000-0000-4000-8001-000000000019');
    await expect(editedAudit.getByText('Load more audit events')).toHaveCount(0);
    const cancelledHistoryRow = history.locator('.occurrence-history-item').filter({ hasText: 'Sample cancelled occurrence 4' });
    const cancellationAudit = cancelledHistoryRow.locator('details.occurrence-audit');
    await cancellationAudit.locator(':scope > summary').click();
    await expect(cancellationAudit.getByText('Previous schedule: Every 1 month, from January 31, 2026')).toBeVisible();
    const incompleteSnapshotRow = history.locator('.occurrence-history-item').filter({ hasText: 'Sample cancelled occurrence 8' });
    await incompleteSnapshotRow.locator('details.occurrence-audit > summary').click();
    await expect(incompleteSnapshotRow.getByText('Previous schedule details unavailable.')).toBeVisible();
    const plannedAuditRow = history.locator('.occurrence-history-item').filter({ hasText: 'Sample planned occurrence 1 · R$ 125.00' });
    const plannedAudit = plannedAuditRow.locator('details.occurrence-audit');
    await plannedAudit.locator(':scope > summary').click();
    await expect(plannedAudit.getByRole('status').getByText('Loading audit events…')).toBeVisible();
    await expect(plannedAudit.getByRole('alert')).toContainText('Unable to load audit events.');
    await plannedAudit.getByRole('button', { name: 'Try again' }).click();
    await expect(plannedAudit.getByText('No audit events recorded.')).toBeVisible();
    await history.getByRole('button', { name: 'Load more occurrences' }).click();
    await expect.poll(() => historyRequests.length).toBe(2);
    const secondHistoryUrl = new URL(historyRequests[1] ?? 'http://local.invalid');
    expect(secondHistoryUrl.searchParams.get('limit')).toBe('20');
    expect(secondHistoryUrl.searchParams.get('cursorDate')).toBe('2027-08-15');
    expect(secondHistoryUrl.searchParams.get('cursorId')).toBe('30000000-0000-4000-8000-000000000021');
    await expect(history.getByText('Sample planned occurrence 21')).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    await page.getByRole('button', { name: 'Edit future' }).click();
    const editor = page.locator('article.resource-row').first();
    await editor.getByLabel('Apply changes to').selectOption('occurrence');
    await editor.getByLabel('Occurrence', { exact: true }).selectOption(firstOccurrenceId);
    await editor.getByLabel('Description').fill('One-time sample adjustment');
    await editor.getByLabel('Accounting period').fill('2035-04');
    await editor.getByRole('button', { name: 'Save changes' }).click();
    await expect.poll(() => updates.length).toBe(1);
    await expect(page.locator('.form-message[role="status"]')).toContainText('Occurrence updated once. Due date unchanged; accounting period saved separately.');
    expect(updates[0]).toMatchObject({ editScope: 'occurrence', occurrenceId: firstOccurrenceId,
      description: 'One-time sample adjustment', accountingPeriod: '2035-04' });
    expect(updates[0]).not.toHaveProperty('intervalUnit');

    const refreshedHistory = page.locator('article.resource-row').first().locator('details.recurrence-history');
    await refreshedHistory.locator(':scope > summary').click();
    const previouslyEditedRow = refreshedHistory.locator('.occurrence-history-item').filter({ hasText: 'Sample individual adjustment' });
    await previouslyEditedRow.getByRole('button', { name: 'Edit this occurrence' }).click();
    const repeatEditor = page.locator('article.resource-row').first();
    await expect(repeatEditor.getByLabel('Description')).toHaveValue('Sample individual adjustment');
    await repeatEditor.getByLabel('Amount (BRL)').fill('');
    await repeatEditor.getByLabel('Amount (BRL)').fill('175,00');
    await repeatEditor.getByRole('button', { name: 'Save changes' }).click();
    await expect.poll(() => updates.length).toBe(2);
    expect(updates[1]).toMatchObject({ editScope: 'occurrence', occurrenceId: editedOccurrenceId, amountCents: 17500 });

    await page.getByRole('button', { name: 'Edit future' }).click();
    const seriesEditor = page.locator('article.resource-row').first();
    await seriesEditor.getByLabel('Apply changes to').selectOption('series');
    await seriesEditor.getByLabel('Starting occurrence', { exact: true }).selectOption(secondOccurrenceId);
    await expect(seriesEditor.getByLabel('Accounting period')).toHaveCount(0);
    await seriesEditor.getByLabel('Amount (BRL)').fill('');
    await seriesEditor.getByLabel('Amount (BRL)').fill('150,00');
    await seriesEditor.getByRole('button', { name: 'Save changes' }).click();
    await expect.poll(() => updates.length).toBe(3);
    expect(updates[2]).toMatchObject({ editScope: 'series', occurrenceId: secondOccurrenceId, amountCents: 15000 });
  } finally {
    await context.close().catch(() => undefined);
  }
});

test('clears the recurrence creation confirmation automatically', async ({ browser }) => {
  const context = await browser.newContext();
  try {
    const page = await signIn(context);
    await mockRecurrenceApi(page, [], [], []);
    await page.goto('/recurrences');
    await page.getByRole('button', { name: 'Add recurrence' }).click();
    const dialog = page.getByRole('dialog');
    await dialog.getByLabel('Description').fill('Temporary test bill');
    await dialog.getByLabel('Amount (BRL)').fill('100,00');
    await dialog.getByLabel('Due day of month').fill('10');
    await dialog.getByLabel('Responsible party').selectOption('shared');
    await dialog.getByRole('button', { name: 'Create recurrence' }).click();
    const confirmation = page.locator('.form-message[role="status"]');
    await expect(confirmation).toContainText('Recurrence created. Future occurrences are generated by the local scheduler.');
    await expect(confirmation).toHaveCount(0, { timeout: 7000 });
  } finally {
    await context.close().catch(() => undefined);
  }
});

test('deletes a recurrence rule without deleting its generated transactions', async ({ browser }) => {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const deletions: string[] = [];
  try {
    const page = await signIn(context);
    await mockRecurrenceApi(page, [], [], [], deletions);
    await page.goto('/recurrences');
    const rule = page.locator('article.resource-row').filter({ hasText: 'Sample monthly expense' });
    await expect(rule).toBeVisible();
    await rule.locator('summary.action-menu-trigger').click();
    await page.getByRole('button', { name: 'Delete recurrence' }).click();
    await expect(page.getByRole('dialog', { name: 'Delete recurrence?' })).toBeVisible();
    await expect(page.getByText('Existing transactions and their history will be kept.')).toBeVisible();
    await page.getByRole('button', { name: 'Confirm deletion' }).click();
    await expect.poll(() => deletions.length).toBe(1);
    expect(new URL(deletions[0] ?? 'http://local.invalid').pathname).toBe(`/api/v1/recurrences/${ruleId}`);
    await expect(rule).toHaveCount(0);
  } finally {
    await context.close().catch(() => undefined);
  }
});
