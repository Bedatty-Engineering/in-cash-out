import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { renderToStaticMarkup } from 'react-dom/server';
import type { ReactElement } from 'react';

import { annualStoryCases } from '../../src/stories/annual-dashboard-fixtures.js';
import { AllUnconfigured, AllYearConfigured, LoadingOnly, PartialYear } from '../../src/stories/annual-dashboard.stories.js';

const reconciliationFixture = JSON.parse(readFileSync(
  new URL('../fixtures/dashboard-reconciliation.json', import.meta.url), 'utf8',
)) as {
  readonly fixtureKind: string;
  readonly periods: readonly {
    readonly reportedIncomeCents: number;
    readonly sourceExpensesAllStatusesCents: number;
    readonly paidExpensesCents: number;
    readonly paidFoodCents: number;
    readonly unpaidFoodCents: number;
    readonly unpaidOtherExpensesCents: number;
    readonly pixRegisterCents: number;
    readonly paidFoodPixCents: number;
    readonly reportedPixOutflowsCents: number;
  }[];
};

describe('annual dashboard visual fixtures', () => {
  it('selects four isolated dashboard states with twelve stock points each', () => {
    expect(Object.keys(annualStoryCases)).toEqual([
      'all_unconfigured',
      'partial_year',
      'all_year_configured',
      'loading_only',
    ]);
    for (const story of Object.values(annualStoryCases)) {
      if (story.data === null) continue;
      expect(story.data.investmentBalanceByCompetence).toHaveLength(12);
    }
    expect(annualStoryCases.all_unconfigured.data?.investmentBalanceByCompetence.every((point) => point.balanceCents === null)).toBe(true);
    expect(annualStoryCases.partial_year.data?.investmentBalanceByCompetence.slice(0, 7).every((point) => point.balanceCents === null)).toBe(true);
    expect(annualStoryCases.partial_year.data?.investmentBalanceByCompetence[7]?.balanceCents).toBe(0);
    expect(annualStoryCases.all_year_configured.data?.investmentBalanceByCompetence.every((point) => point.balanceCents !== null)).toBe(true);
    expect(annualStoryCases.loading_only.data).toBeNull();
  });

  it('uses explicitly synthetic reconciliation amounts while preserving cent-level formulas', () => {
    expect(reconciliationFixture.fixtureKind).toBe('synthetic_reconciliation');
    for (const period of reconciliationFixture.periods) {
      const amounts = [period.reportedIncomeCents, period.sourceExpensesAllStatusesCents,
        period.paidExpensesCents, period.paidFoodCents, period.unpaidFoodCents,
        period.unpaidOtherExpensesCents, period.pixRegisterCents, period.paidFoodPixCents,
        period.reportedPixOutflowsCents];
      expect(amounts.every(Number.isSafeInteger)).toBe(true);
      expect(Math.abs(period.paidExpensesCents + period.unpaidFoodCents + period.unpaidOtherExpensesCents
        - period.sourceExpensesAllStatusesCents)).toBeLessThanOrEqual(1);
      expect(Math.abs(period.pixRegisterCents + period.paidFoodPixCents
        - period.reportedPixOutflowsCents)).toBeLessThanOrEqual(1);
      expect(period.paidFoodPixCents).toBeLessThanOrEqual(period.paidFoodCents);
    }
  });

  it('renders one unique visible state marker per captured story', () => {
    const stories = [AllUnconfigured, PartialYear, AllYearConfigured, LoadingOnly];
    const markers = stories.map((story) => {
      const args = {
        filters: { responsibleParty: '', accountId: '', categoryId: '' },
        accounts: [],
        categories: [],
        onYearChange: () => undefined,
        onFilterChange: () => undefined,
        ...story.args,
      };
      const markup = renderToStaticMarkup(story.render?.(args, {} as never) as ReactElement);
      const marker = markup.match(/data-testid="annual-story-state-marker">([^<]+)</)?.[1];
      expect(marker).toBeDefined();
      return marker;
    });
    expect(new Set(markers).size).toBe(stories.length);
  });
});
