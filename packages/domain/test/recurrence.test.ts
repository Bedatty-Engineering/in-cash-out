import { describe, expect, it } from 'vitest';

import {
  getNextMonthlyDueDate,
  getMonthlyDueDateInCurrentMonth,
  getDefaultRecurrenceCompetence,
  generateRecurrenceDatesThroughNextYearEnd,
  generateRecurrenceDates,
} from '../src/recurrence.js';

describe('generateRecurrenceDates', () => {
  it('chooses the next occurrence on the requested day of the month', () => {
    expect(getNextMonthlyDueDate(10, '2026-10-07')).toBe('2026-10-10');
    expect(getNextMonthlyDueDate(5, '2026-10-07')).toBe('2026-11-05');
    expect(getNextMonthlyDueDate(31, '2026-02-10')).toBe('2026-02-28');
  });

  it('keeps an already-passed due day in the current month as an overdue occurrence', () => {
    expect(getMonthlyDueDateInCurrentMonth(5, '2026-10-07')).toBe('2026-10-05');
    expect(getMonthlyDueDateInCurrentMonth(10, '2026-10-07')).toBe('2026-10-10');
    expect(getMonthlyDueDateInCurrentMonth(31, '2026-02-10')).toBe('2026-02-28');
  });

  it('generates weekly dates from the start-date anchor with inclusive bounds', () => {
    expect(
      generateRecurrenceDates(
        {
          frequency: 'weekly',
          startDate: '2026-01-07',
          endDate: '2026-01-28',
        },
        '2026-01-08',
        '2026-01-28',
      ),
    ).toEqual(['2026-01-14', '2026-01-21', '2026-01-28']);
  });

  it('generates monthly dates without drifting after a short month', () => {
    expect(
      generateRecurrenceDates(
        { frequency: 'monthly', startDate: '2026-01-31' },
        '2026-01-01',
        '2026-03-31',
      ),
    ).toEqual(['2026-01-31', '2026-02-28', '2026-03-31']);
  });

  it('keeps the selected day of the month after clamping shorter months', () => {
    expect(
      generateRecurrenceDates(
        { frequency: 'monthly', startDate: '2026-10-30', dueDay: 31 },
        '2026-10-30',
        '2027-03-31',
      ),
    ).toEqual(['2026-10-31', '2026-11-30', '2026-12-31', '2027-01-31', '2027-02-28', '2027-03-31']);
  });

  it('keeps a February 29 annual anchor through common and leap years', () => {
    expect(
      generateRecurrenceDates(
        { frequency: 'annual', startDate: '2024-02-29' },
        '2024-01-01',
        '2028-12-31',
      ),
    ).toEqual([
      '2024-02-29',
      '2025-02-28',
      '2026-02-28',
      '2027-02-28',
      '2028-02-29',
    ]);
  });

  it('includes the rule start and end dates when they are occurrences', () => {
    expect(
      generateRecurrenceDates(
        {
          frequency: 'monthly',
          startDate: '2026-03-31',
          endDate: '2026-05-31',
        },
        '2026-03-31',
        '2026-05-31',
      ),
    ).toEqual(['2026-03-31', '2026-04-30', '2026-05-31']);
  });

  it('generates deterministically within caller-supplied inclusive bounds', () => {
    const rule = { frequency: 'monthly', startDate: '2026-01-31' } as const;
    const expected = [
      '2026-01-31',
      '2026-02-28',
      '2026-03-31',
      '2026-04-30',
      '2026-05-31',
      '2026-06-30',
      '2026-07-31',
      '2026-08-31',
      '2026-09-30',
      '2026-10-31',
      '2026-11-30',
      '2026-12-31',
      '2027-01-31',
    ];

    expect(
      generateRecurrenceDates(rule, '2026-01-31', '2027-01-31'),
    ).toEqual(expected);
    expect(
      generateRecurrenceDates(rule, '2026-01-31', '2027-01-31'),
    ).toEqual(expected);
  });

  it('rejects invalid date-only values', () => {
    expect(() =>
      generateRecurrenceDates(
        { frequency: 'monthly', startDate: '2026-02-29' },
        '2026-01-01',
        '2026-12-31',
      ),
    ).toThrow('valid ISO date');
  });

  it('rejects an end date before the start date', () => {
    expect(() =>
      generateRecurrenceDates(
        {
          frequency: 'weekly',
          startDate: '2026-01-07',
          endDate: '2026-01-06',
        },
        '2026-01-01',
        '2026-02-01',
      ),
    ).toThrow('endDate must be on or after startDate');
  });

  it('generates a custom two-month interval from the original day anchor', () => {
    expect(
      generateRecurrenceDates(
        {
          frequency: 'custom',
          startDate: '2026-01-31',
          interval: { unit: 'month', every: 2 },
        },
        '2026-01-01',
        '2026-06-30',
      ),
    ).toEqual(['2026-01-31', '2026-03-31', '2026-05-31']);
  });

  it('supports custom intervals in days, weeks, and years', () => {
    expect(
      generateRecurrenceDates(
        { frequency: 'custom', startDate: '2026-01-01', interval: { unit: 'day', every: 3 } },
        '2026-01-01',
        '2026-01-10',
      ),
    ).toEqual(['2026-01-01', '2026-01-04', '2026-01-07', '2026-01-10']);
    expect(
      generateRecurrenceDates(
        { frequency: 'custom', startDate: '2026-01-07', interval: { unit: 'week', every: 2 } },
        '2026-01-01',
        '2026-02-10',
      ),
    ).toEqual(['2026-01-07', '2026-01-21', '2026-02-04']);
    expect(
      generateRecurrenceDates(
        { frequency: 'custom', startDate: '2024-02-29', interval: { unit: 'year', every: 2 } },
        '2024-01-01',
        '2030-12-31',
      ),
    ).toEqual(['2024-02-29', '2026-02-28', '2028-02-29', '2030-02-28']);
  });

  it('uses the due-date month as the default accounting competence', () => {
    expect(getDefaultRecurrenceCompetence('2026-02-28')).toBe('2026-02');
  });

  it('rejects a custom interval without a positive integer', () => {
    expect(() =>
      generateRecurrenceDates(
        {
          frequency: 'custom',
          startDate: '2026-01-01',
          interval: { unit: 'day', every: 0 },
        },
        '2026-01-01',
        '2026-02-01',
      ),
    ).toThrow('positive safe integer');
  });

  it('includes the rest of this calendar year and all of next year through December', () => {
    expect(
      generateRecurrenceDatesThroughNextYearEnd(
        { frequency: 'monthly', startDate: '2025-10-10', dueDay: 10 },
        '2026-10-07',
      ),
    ).toEqual([
      '2026-10-10', '2026-11-10', '2026-12-10',
      '2027-01-10', '2027-02-10', '2027-03-10', '2027-04-10', '2027-05-10', '2027-06-10',
      '2027-07-10', '2027-08-10', '2027-09-10', '2027-10-10', '2027-11-10', '2027-12-10',
    ]);
  });
});
