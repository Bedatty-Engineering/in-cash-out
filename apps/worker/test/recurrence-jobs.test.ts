import type { Pool } from 'pg';
import { describe, expect, it } from 'vitest';

import { getSaoPauloDate, runMonthlyIncomeCredits, runRecurrenceJobs, type RecurrenceRuleRow } from '../src/recurrence-jobs.js';

describe('runRecurrenceJobs', () => {
  it('generates a missed monthly due date in the current month so it can remain pending', async () => {
    const createdDates: string[] = [];
    const database = {
      query: async <Row>(statement: string, values: readonly unknown[] = []) => {
        if (statement.includes('list_active_recurrence_rules_v3')) {
          return { rows: [{
            id: '00000000-0000-4000-8000-000000000001', household_id: '10000000-0000-4000-8000-000000000001',
            description: 'Water', transaction_type: 'expense', amount_cents: '10616', amount_mode: 'fixed',
            responsible_party: 'shared', account_id: null, category_id: null, interval_unit: 'month',
            interval_count: 1, due_day: 5, start_date: '2026-10-05', end_date: null, latest_occurrence_date: null,
          }] } as { rows: Row[] };
        }
        if (statement.includes('create_recurrence_occurrence')) {
          createdDates.push(String(values[1]));
          return { rows: [{ transaction_id: 'transaction-1' }] } as { rows: Row[] };
        }
        if (statement.includes('promote_due_recurrence_occurrences')) return { rows: [{ promoted_count: 1 }] } as { rows: Row[] };
        throw new Error(`Unexpected statement: ${statement}`);
      },
    };

    await expect(runRecurrenceJobs(database as unknown as Pick<Pool, 'query'>, '2026-10-07')).resolves.toMatchObject({ generatedCount: 15 });
    expect(createdDates).toContain('2026-10-05');
  });

  it('backfills a missed variable monthly due date even when later estimates already exist', async () => {
    const createdDates: string[] = [];
    const database = {
      query: async <Row>(statement: string, values: readonly unknown[] = []) => {
        if (statement.includes('list_active_recurrence_rules_v3')) {
          return { rows: [{
            id: '00000000-0000-4000-8000-000000000002', household_id: '10000000-0000-4000-8000-000000000001',
            description: 'Water', transaction_type: 'expense', amount_cents: '10616', amount_mode: 'average',
            responsible_party: 'shared', account_id: null, category_id: null, interval_unit: 'month',
            interval_count: 1, due_day: 5, start_date: '2026-10-05', end_date: null, latest_occurrence_date: '2026-11-05',
          }] } as { rows: Row[] };
        }
        if (statement.includes('create_recurrence_occurrence')) {
          createdDates.push(String(values[1]));
          return { rows: [{ transaction_id: `transaction-${createdDates.length}` }] } as { rows: Row[] };
        }
        if (statement.includes('promote_due_recurrence_occurrences')) return { rows: [{ promoted_count: 1 }] } as { rows: Row[] };
        throw new Error(`Unexpected statement: ${statement}`);
      },
    };

    await runRecurrenceJobs(database as unknown as Pick<Pool, 'query'>, '2026-10-07');
    expect(createdDates).toContain('2026-10-05');
  });

  it('generates anchored monthly occurrences through December next year and promotes due plans', async () => {
    const rules: RecurrenceRuleRow[] = [
      {
        id: '00000000-0000-4000-8000-000000000001',
        household_id: '10000000-0000-4000-8000-000000000001',
        description: 'Sample monthly expense',
        transaction_type: 'expense',
        amount_cents: '12500',
        amount_mode: 'fixed',
        responsible_party: 'shared',
        account_id: null,
        category_id: null,
        interval_unit: 'month',
        interval_count: 1,
        due_day: 31,
        start_date: '2025-01-31',
        end_date: null,
        latest_occurrence_date: null,
      },
      {
        id: '00000000-0000-4000-8000-000000000002',
        household_id: '10000000-0000-4000-8000-000000000001',
        description: 'Sample annual expense',
        transaction_type: 'expense',
        amount_cents: '5000',
        amount_mode: 'fixed',
        responsible_party: 'shared',
        account_id: null,
        category_id: null,
        interval_unit: 'year',
        interval_count: 1,
        due_day: 25,
        start_date: '2025-09-25',
        end_date: null,
        latest_occurrence_date: null,
      },
    ];
    const createdDates: string[] = [];
    const database = {
      query: async <Row>(statement: string, values: readonly unknown[] = []) => {
        if (statement.includes('list_active_recurrence_rules_v3')) {
          return { rows: rules } as { rows: Row[] };
        }
        if (statement.includes('create_recurrence_occurrence')) {
          createdDates.push(String(values[1]));
          return { rows: [{ transaction_id: `transaction-${createdDates.length}` }] } as { rows: Row[] };
        }
        if (statement.includes('promote_due_recurrence_occurrences')) {
          return { rows: [{ promoted_count: 3 }] } as { rows: Row[] };
        }
        throw new Error(`Unexpected statement: ${statement}`);
      },
    };

    await expect(runRecurrenceJobs(database as unknown as Pick<Pool, 'query'>, '2026-09-25')).resolves.toEqual({
      generatedCount: 18,
      promotedCount: 3,
      skippedClosedGenerationCount: 0,
      skippedClosedPromotionCount: 0,
    });
    expect(createdDates.slice(0, 16)).toEqual([
      '2026-09-30', '2026-10-31', '2026-11-30', '2026-12-31',
      '2027-01-31', '2027-02-28', '2027-03-31', '2027-04-30',
      '2027-05-31', '2027-06-30', '2027-07-31', '2027-08-31',
      '2027-09-30', '2027-10-31', '2027-11-30', '2027-12-31',
    ]);
    expect(createdDates.at(-1)).toBe('2027-09-25');
  });

  it('does not double-count database-deduplicated occurrences after a worker restart', async () => {
    let writeCount = 0;
    const database = {
      query: async <Row>(statement: string) => {
        if (statement.includes('list_active_recurrence_rules_v3')) {
          return { rows: [{
            id: '00000000-0000-4000-8000-000000000001',
            household_id: '10000000-0000-4000-8000-000000000001',
            description: 'Sample daily expense',
            transaction_type: 'expense',
            amount_cents: '100',
            amount_mode: 'fixed',
            responsible_party: 'shared',
            account_id: null,
            category_id: null,
            interval_unit: 'day',
            interval_count: 999_999,
            due_day: 25,
            start_date: '2026-09-25',
            end_date: null,
            latest_occurrence_date: null,
          }] } as { rows: Row[] };
        }
        if (statement.includes('create_recurrence_occurrence')) {
          writeCount += 1;
          return { rows: [{ transaction_id: null }] } as { rows: Row[] };
        }
        return { rows: [{ promoted_count: 0 }] } as { rows: Row[] };
      },
    };

    const databaseClient = database as unknown as Pick<Pool, 'query'>;
    await expect(runRecurrenceJobs(databaseClient, '2026-09-25')).resolves.toEqual({
      generatedCount: 0,
      promotedCount: 0,
      skippedClosedGenerationCount: 0,
      skippedClosedPromotionCount: 0,
    });
    await expect(runRecurrenceJobs(databaseClient, '2026-09-25')).resolves.toEqual({
      generatedCount: 0,
      promotedCount: 0,
      skippedClosedGenerationCount: 0,
      skippedClosedPromotionCount: 0,
    });
    expect(writeCount).toBe(2);
  });

  it('reports closed occurrence competences and continues promotion deterministically', async () => {
    const database = {
      query: async <Row>(statement: string) => {
        if (statement.includes('list_active_recurrence_rules_v3')) {
          return { rows: [{
            id: '00000000-0000-4000-8000-000000000001',
            household_id: '10000000-0000-4000-8000-000000000001',
            description: 'Sample daily expense',
            transaction_type: 'expense', amount_cents: '100', amount_mode: 'fixed', responsible_party: 'shared',
            account_id: null, category_id: null, interval_unit: 'day', interval_count: 999_999,
            start_date: '2026-09-25', end_date: null, due_day: 25, latest_occurrence_date: null,
          }] } as { rows: Row[] };
        }
        if (statement.includes('create_recurrence_occurrence')) {
          const error = Object.assign(new Error('Closed competence'), { code: 'P0002' });
          throw error;
        }
        if (statement.includes('promote_due_recurrence_occurrences_detailed')) {
          return { rows: [{ promoted_count: 2, skipped_closed_count: 3 }] } as { rows: Row[] };
        }
        throw new Error(`Unexpected statement: ${statement}`);
      },
    };

    await expect(runRecurrenceJobs(database as unknown as Pick<Pool, 'query'>, '2026-09-25')).resolves.toEqual({
      generatedCount: 0,
      promotedCount: 2,
      skippedClosedGenerationCount: 1,
      skippedClosedPromotionCount: 3,
    });
  });

  it('uses the household accounting timezone when determining the current date', () => {
    expect(getSaoPauloDate(new Date('2026-09-25T02:30:00.000Z'))).toBe('2026-09-24');
  });

  it('generates variable estimates through December next year and does not duplicate them', async () => {
    let latestOccurrenceDate: string | null = null;
    const createdDates: string[] = [];
    const database = {
      query: async <Row>(statement: string, values: readonly unknown[] = []) => {
        if (statement.includes('list_active_recurrence_rules_v3')) {
          return { rows: [{
            id: '00000000-0000-4000-8000-000000000003',
            household_id: '10000000-0000-4000-8000-000000000001',
            description: 'Electricity', transaction_type: 'expense', amount_cents: '0',
            amount_mode: 'average', responsible_party: 'shared', account_id: null, category_id: null,
            interval_unit: 'month', interval_count: 1, start_date: '2026-09-30', end_date: null,
            due_day: 30,
            latest_occurrence_date: latestOccurrenceDate,
          }] } as { rows: Row[] };
        }
        if (statement.includes('create_recurrence_occurrence')) {
          const occurrenceDate = String(values[1]);
          createdDates.push(occurrenceDate);
          latestOccurrenceDate = occurrenceDate;
          return { rows: [{ transaction_id: `variable-${createdDates.length}` }] } as { rows: Row[] };
        }
        if (statement.includes('promote_due_recurrence_occurrences')) return { rows: [{ promoted_count: 0 }] } as { rows: Row[] };
        throw new Error(`Unexpected statement: ${statement}`);
      },
    };

    await runRecurrenceJobs(database as unknown as Pick<Pool, 'query'>, '2026-09-25');
    expect(createdDates).toEqual([
      '2026-09-30', '2026-10-30', '2026-11-30', '2026-12-30',
      '2027-01-30', '2027-02-28', '2027-03-30', '2027-04-30', '2027-05-30', '2027-06-30',
      '2027-07-30', '2027-08-30', '2027-09-30', '2027-10-30', '2027-11-30', '2027-12-30',
    ]);
    await runRecurrenceJobs(database as unknown as Pick<Pool, 'query'>, '2026-09-26');
    expect(createdDates).toHaveLength(16);
    await runRecurrenceJobs(database as unknown as Pick<Pool, 'query'>, '2026-10-01');
    expect(createdDates).toHaveLength(16);
  });
});

describe('runMonthlyIncomeCredits', () => {
  it('processes monthly credits idempotently for the current Sao Paulo date', async () => {
    const calls: readonly unknown[][] = [];
    const database = {
      query: async <Row>(statement: string, values: readonly unknown[] = []) => {
        (calls as unknown[][]).push([statement, ...values]);
        return { rows: [] as Row[] };
      },
    };
    await runMonthlyIncomeCredits(database as unknown as Pick<Pool, 'query'>, '2026-11-01');
    expect(calls).toEqual([["SELECT public.process_monthly_income_sources($1::date)", '2026-11-01']]);
  });
});
