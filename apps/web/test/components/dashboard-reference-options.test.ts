import { afterEach, describe, expect, it, vi } from 'vitest';

import { createLatestRequest, dashboardDisplayState, loadDashboardReferences } from '../../src/app/(protected)/dashboard/page.js';

afterEach(() => vi.unstubAllGlobals());

describe('annual dashboard reference options', () => {
  it('starts account and category requests together for the authenticated household', async () => {
    const requests: string[] = [];
    const pending: { resolve: (value: Response) => void }[] = [];
    vi.stubGlobal('fetch', vi.fn((url: string) => new Promise<Response>((resolve) => {
      requests.push(url);
      pending.push({ resolve });
    })));

    const loading = loadDashboardReferences('10000000-0000-4000-8000-000000000001');
    expect(requests).toEqual([
      '/api/v1/accounts?householdId=10000000-0000-4000-8000-000000000001&limit=100',
      '/api/v1/categories?householdId=10000000-0000-4000-8000-000000000001&limit=100',
    ]);
    pending[0]!.resolve({ ok: true, json: async () => [{ id: 'account', name: 'Checking' }] } as Response);
    pending[1]!.resolve({ ok: true, json: async () => [{ id: 'category', name: 'Food' }] } as Response);
    await expect(loading).resolves.toEqual({ accounts: [{ id: 'account', name: 'Checking' }], categories: [{ id: 'category', name: 'Food' }] });
  });

  it('loads options beyond the first 100 for both resources', async () => {
    const requests: string[] = [];
    vi.stubGlobal('fetch', vi.fn(async (url: string) => {
      requests.push(url);
      const offset = Number(new URL(url, 'http://local').searchParams.get('offset') ?? 0);
      const kind = url.includes('/accounts?') ? 'account' : 'category';
      return { ok: true, json: async () => Array.from({ length: offset === 0 ? 100 : 2 }, (_, index) => ({ id: `${kind}-${offset + index}`, name: `${kind} ${offset + index}` })) } as Response;
    }));
    const result = await loadDashboardReferences('household');
    expect(result.accounts).toHaveLength(102);
    expect(result.categories).toHaveLength(102);
    expect(requests).toContain('/api/v1/accounts?householdId=household&limit=100&offset=100');
    expect(requests).toContain('/api/v1/categories?householdId=household&limit=100&offset=100');
  });
});

describe('dashboard loading and error state', () => {
  it('rejects obsolete responses after another query starts', () => {
    const requests = createLatestRequest();
    const old = requests.begin();
    const current = requests.begin();
    expect(requests.isCurrent(old)).toBe(false);
    expect(requests.isCurrent(current)).toBe(true);
  });

  it('shows validation instead of prior annual totals for a cleared year', () => {
    expect(dashboardDisplayState({
      householdId: 'household', mode: 'annual', loading: false, error: false,
      referenceError: false, referencesHouseholdId: 'household', dataMode: 'annual',
      year: '',
    })).toBe('invalid-year');
  });
  it('shows an annual request error after switching from monthly even when monthly data remains', () => {
    expect(dashboardDisplayState({
      householdId: '10000000-0000-4000-8000-000000000001',
      mode: 'annual',
      loading: false,
      error: true,
      referenceError: false,
      referencesHouseholdId: '10000000-0000-4000-8000-000000000001',
      dataMode: 'monthly',
    })).toBe('error');
  });

  it('waits for the annual response after switching from monthly', () => {
    expect(dashboardDisplayState({
      householdId: '10000000-0000-4000-8000-000000000001',
      mode: 'annual',
      loading: false,
      error: false,
      referenceError: false,
      referencesHouseholdId: '10000000-0000-4000-8000-000000000001',
      dataMode: 'monthly',
    })).toBe('loading');
  });
});
