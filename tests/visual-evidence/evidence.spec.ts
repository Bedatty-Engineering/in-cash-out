import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';

import { expect, test } from '@playwright/test';

const CASES = [
  { component: 'annual-investment-stock', state: 'all-unconfigured', marker: 'Annual investment state: all months unconfigured', url: '/iframe.html?id=dashboard-annual-investments-stock--all-unconfigured&viewMode=story' },
  { component: 'annual-investment-stock', state: 'partial-year', marker: 'Annual investment state: partial year configured', url: '/iframe.html?id=dashboard-annual-investments-stock--partial-year&viewMode=story' },
  { component: 'annual-investment-stock', state: 'all-year-configured', marker: 'Annual investment state: all year configured', url: '/iframe.html?id=dashboard-annual-investments-stock--all-year-configured&viewMode=story' },
  { component: 'annual-dashboard', state: 'loading-only', marker: 'Loading dashboard state', url: '/iframe.html?id=dashboard-annual-investments-stock--loading-only&viewMode=story' },
] as const;

if (new Set(CASES.map(({ marker }) => marker)).size !== CASES.length) {
  throw new Error('Each visual evidence case must have a unique state marker.');
}

const VIEWPORTS = [
  { name: 'mobile-375', width: 375, height: 800 },
  { name: 'tablet-768', width: 768, height: 900 },
  { name: 'desktop-1280', width: 1280, height: 900 },
] as const;

const unitId = process.env.RING_UNIT_ID;
if (!unitId) throw new Error('RING_UNIT_ID is required for visual evidence.');
const baseUrl = process.env.RING_EVIDENCE_BASE_URL ?? 'http://localhost:6006';
const artifactRoot = path.resolve('docs/ring-running-dev-cycle-frontend/visual-evidence', unitId);
const messages: Array<{ caseId: string; viewport: string; kind: 'console' | 'pageerror'; level: string; text: string }> = [];
const screenshots: Array<{ component: string; state: string; viewport: string; path: string }> = [];

test('captures every case and viewport with its console messages', async ({ context }) => {
  for (const entry of CASES) {
    for (const viewport of VIEWPORTS) {
      const caseId = `${entry.component}__${entry.state}__${viewport.name}`;
      await test.step(caseId, async () => {
        const page = await context.newPage();
        const errors: string[] = [];
        page.on('console', (message) => {
          messages.push({ caseId, viewport: viewport.name, kind: 'console', level: message.type(), text: message.text() });
          if (message.type() === 'error') errors.push(message.text());
        });
        page.on('pageerror', (error) => {
          messages.push({ caseId, viewport: viewport.name, kind: 'pageerror', level: 'error', text: error.message });
          errors.push(error.message);
        });
        await page.clock.install({ time: new Date('2025-01-01T00:00:00Z') });
        await page.setViewportSize({ width: viewport.width, height: viewport.height });
        await page.goto(entry.url, { waitUntil: 'load' });
        await expect(page.locator('#storybook-root, #root, main').first()).toBeVisible();
        const marker = page.getByTestId('annual-story-state-marker');
        await expect(marker, `state marker in ${caseId}`).toHaveCount(1);
        await expect(marker, `visible state marker in ${caseId}`).toBeVisible();
        await expect(marker, `expected state in ${caseId}`).toHaveText(entry.marker);
        await page.evaluate(() => document.fonts.ready);
        const relativePath = `screenshots/${caseId}.png`;
        await mkdir(path.join(artifactRoot, 'screenshots'), { recursive: true });
        await page.screenshot({ path: path.join(artifactRoot, relativePath), animations: 'disabled', caret: 'hide', fullPage: true });
        screenshots.push({ component: entry.component, state: entry.state, viewport: viewport.name, path: relativePath });
        expect.soft(errors, `console/page errors in ${caseId}`).toEqual([]);
        await page.close();
      });
    }
  }
});

test.afterAll(async () => {
  await mkdir(artifactRoot, { recursive: true });
  const errorCount = messages.filter((message) => message.level === 'error').length;
  const verdict = errorCount === 0 && screenshots.length === CASES.length * VIEWPORTS.length ? 'PASS' : 'FAIL';
  await writeFile(path.join(artifactRoot, 'console-report.json'), `${JSON.stringify({ unit: unitId, errorCount, messages }, null, 2)}\n`);
  const rows = screenshots.map((shot) => `| ${shot.component} | ${shot.state} | ${shot.viewport} | [View](${shot.path}) |`);
  const markdown = [
    '# Visual evidence',
    '',
    `- Unit: ${unitId}`,
    `- Date: ${process.env.RING_EVIDENCE_DATE ?? '2025-01-01'}`,
    `- Base URL: ${baseUrl}`,
    `- Console/page errors: ${errorCount}`,
    `- Verdict: ${verdict}`,
    '',
    '| Component | State | Viewport | Screenshot |',
    '| --- | --- | --- | --- |',
    ...rows,
    '',
  ].join('\n');
  await writeFile(path.join(artifactRoot, 'evidence.md'), markdown);
});
