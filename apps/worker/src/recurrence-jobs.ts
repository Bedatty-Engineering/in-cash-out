import type { Pool } from 'pg';

import {
  generateRecurrenceDatesThroughNextYearEnd,
  type RecurrenceFrequency,
  type RecurrenceIntervalUnit,
} from '@in-cash-out/domain/recurrence';

export interface RecurrenceRuleRow {
  readonly id: string;
  readonly household_id: string;
  readonly description: string;
  readonly transaction_type: 'income' | 'expense';
  readonly amount_cents: string;
  readonly amount_mode: 'fixed' | 'average';
  readonly responsible_party: 'he' | 'she' | 'shared';
  readonly account_id: string | null;
  readonly category_id: string | null;
  readonly interval_unit: RecurrenceIntervalUnit;
  readonly interval_count: number;
  readonly due_day: number;
  readonly start_date: string;
  readonly end_date: string | null;
  readonly latest_occurrence_date: string | null;
}

export interface RecurrenceJobResult {
  readonly generatedCount: number;
  readonly promotedCount: number;
  readonly skippedClosedGenerationCount: number;
  readonly skippedClosedPromotionCount: number;
}

export async function runMonthlyIncomeCredits(database: Pick<Pool, 'query'>, targetDate: string): Promise<number> {
  const result = await database.query<{ readonly process_monthly_income_sources: number | string }>(
    'SELECT public.process_monthly_income_sources($1::date)',
    [targetDate],
  );
  return Number(result.rows[0]?.process_monthly_income_sources ?? 0);
}

export function getSaoPauloDate(now = new Date()): string {
  const parts = new Intl.DateTimeFormat('en-CA', {
    day: '2-digit',
    month: '2-digit',
    timeZone: 'America/Sao_Paulo',
    year: 'numeric',
  }).formatToParts(now);
  const year = parts.find(({ type }) => type === 'year')?.value;
  const month = parts.find(({ type }) => type === 'month')?.value;
  const day = parts.find(({ type }) => type === 'day')?.value;
  if (year === undefined || month === undefined || day === undefined) {
    throw new Error('Unable to determine the current local date');
  }
  return `${year}-${month}-${day}`;
}

export async function runRecurrenceJobs(
  database: Pick<Pool, 'query'>,
  windowStart: string,
): Promise<RecurrenceJobResult> {
  const rules = await database.query<RecurrenceRuleRow>(
    'SELECT * FROM public.list_active_recurrence_rules_v3()',
  );
  let generatedCount = 0;
  let skippedClosedGenerationCount = 0;

  for (const rule of rules.rows) {
    const generationWindowStart = rule.interval_unit === 'month'
      ? `${windowStart.slice(0, 7)}-01`
      : windowStart;
    let dates = generateRecurrenceDatesThroughNextYearEnd({
      frequency: recurrenceFrequency(rule.interval_unit, rule.interval_count),
      startDate: rule.start_date,
      dueDay: rule.due_day,
      ...(rule.end_date === null ? {} : { endDate: rule.end_date }),
      ...(isSimpleFrequency(rule.interval_unit, rule.interval_count)
        ? {}
        : { interval: { unit: rule.interval_unit, every: rule.interval_count } }),
    }, generationWindowStart);

    if (rule.amount_mode === 'average') {
      dates = dates.filter((date) => date < windowStart || rule.latest_occurrence_date === null || date > rule.latest_occurrence_date);
    }

    for (const occurrenceDate of dates) {
      try {
        const result = await database.query<{ readonly transaction_id: string | null }>(
          'SELECT public.create_recurrence_occurrence($1, $2::date) AS transaction_id',
          [rule.id, occurrenceDate],
        );
        if (result.rows[0]?.transaction_id !== null && result.rows[0] !== undefined) {
          generatedCount += 1;
        }
      } catch (error: unknown) {
        if (isClosedCompetenceError(error)) {
          skippedClosedGenerationCount += 1;
          continue;
        }
        throw error;
      }
    }
  }

  const promotion = await database.query<{
    readonly promoted_count: number;
    readonly skipped_closed_count: number;
  }>(
    'SELECT * FROM public.promote_due_recurrence_occurrences_detailed($1::date)',
    [windowStart],
  );
  return {
    generatedCount,
    promotedCount: promotion.rows[0]?.promoted_count ?? 0,
    skippedClosedGenerationCount,
    skippedClosedPromotionCount: promotion.rows[0]?.skipped_closed_count ?? 0,
  };
}

function isClosedCompetenceError(error: unknown): boolean {
  return typeof error === 'object' && error !== null && 'code' in error && error.code === 'P0002';
}

function isSimpleFrequency(unit: RecurrenceIntervalUnit, count: number): boolean {
  return count === 1 && (unit === 'week' || unit === 'month' || unit === 'year');
}

function recurrenceFrequency(
  unit: RecurrenceIntervalUnit,
  count: number,
): RecurrenceFrequency {
  if (count !== 1) return 'custom';
  if (unit === 'week') return 'weekly';
  if (unit === 'month') return 'monthly';
  if (unit === 'year') return 'annual';
  return 'custom';
}
