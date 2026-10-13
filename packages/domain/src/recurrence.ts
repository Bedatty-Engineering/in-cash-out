export type RecurrenceFrequency = 'weekly' | 'monthly' | 'annual' | 'custom';
export type RecurrenceIntervalUnit = 'day' | 'week' | 'month' | 'year';

export interface RecurrenceInterval {
  readonly unit: RecurrenceIntervalUnit;
  readonly every: number;
}

export interface RecurrenceRuleDates {
  readonly frequency: RecurrenceFrequency;
  readonly startDate: string;
  readonly dueDay?: number;
  readonly endDate?: string;
  readonly interval?: RecurrenceInterval;
}

interface ParsedDate {
  readonly year: number;
  readonly month: number;
  readonly day: number;
  readonly epochMilliseconds: number;
}

export function generateRecurrenceDates(
  rule: RecurrenceRuleDates,
  windowStart: string,
  windowEnd: string,
): string[] {
  const start = parseDateOnly(rule.startDate, 'startDate');
  const end =
    rule.endDate === undefined
      ? undefined
      : parseDateOnly(rule.endDate, 'endDate');
  parseDateOnly(windowStart, 'windowStart');
  parseDateOnly(windowEnd, 'windowEnd');

  if (end !== undefined && rule.endDate! < rule.startDate) {
    throw new RangeError('endDate must be on or after startDate');
  }
  if (rule.dueDay !== undefined && (!Number.isSafeInteger(rule.dueDay) || rule.dueDay < 1 || rule.dueDay > 31)) {
    throw new RangeError('dueDay must be an integer between 1 and 31');
  }
  if (windowEnd < windowStart) {
    throw new RangeError('windowEnd must be on or after windowStart');
  }

  const lowerBound =
    windowStart > rule.startDate ? windowStart : rule.startDate;
  const upperCandidates = [windowEnd];
  if (rule.endDate !== undefined) upperCandidates.push(rule.endDate);
  const upperBound = upperCandidates.reduce((earliest, date) =>
    date < earliest ? date : earliest,
  );

  if (upperBound < lowerBound) return [];

  switch (rule.frequency) {
    case 'weekly':
      return generateWeeklyDates(start, lowerBound, upperBound);
    case 'monthly':
      return generateMonthlyDates(start, lowerBound, upperBound, rule.dueDay);
    case 'annual':
      return generateAnnualDates(start, lowerBound, upperBound, rule.dueDay);
    case 'custom':
      return generateCustomDates(
        start,
        rule.interval,
        rule.dueDay,
        lowerBound,
        upperBound,
      );
    default:
      throw new RangeError('frequency must be weekly, monthly, annual, or custom');
  }
}

export function getDefaultRecurrenceCompetence(dueDate: string): string {
  const { year, month } = parseDateOnly(dueDate, 'dueDate');
  return `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}`;
}

export function getNextMonthlyDueDate(dueDay: number, fromDate: string): string {
  if (!Number.isSafeInteger(dueDay) || dueDay < 1 || dueDay > 31) {
    throw new RangeError('dueDay must be an integer between 1 and 31');
  }
  const from = parseDateOnly(fromDate, 'fromDate');
  let year = from.year;
  let month = from.month;
  let candidate = formatDateOnly(year, month, Math.min(dueDay, daysInMonth(year, month)));
  if (candidate < fromDate) {
    month += 1;
    if (month > 12) {
      year += 1;
      month = 1;
    }
    candidate = formatDateOnly(year, month, Math.min(dueDay, daysInMonth(year, month)));
  }
  return candidate;
}

export function getMonthlyDueDateInCurrentMonth(dueDay: number, fromDate: string): string {
  if (!Number.isSafeInteger(dueDay) || dueDay < 1 || dueDay > 31) {
    throw new RangeError('dueDay must be an integer between 1 and 31');
  }
  const from = parseDateOnly(fromDate, 'fromDate');
  return formatDateOnly(from.year, from.month, Math.min(dueDay, daysInMonth(from.year, from.month)));
}

export function generateRecurrenceDatesThroughNextYearEnd(
  rule: RecurrenceRuleDates,
  windowStart: string,
): string[] {
  const start = parseDateOnly(windowStart, 'windowStart');
  const inclusiveEnd = formatDateOnly(start.year + 1, 12, 31);

  return generateRecurrenceDates(rule, windowStart, inclusiveEnd);
}

function generateCustomDates(
  start: ParsedDate,
  interval: RecurrenceInterval | undefined,
  dueDay: number | undefined,
  lowerBound: string,
  upperBound: string,
): string[] {
  if (interval === undefined) {
    throw new RangeError('custom recurrence requires an interval');
  }
  if (!Number.isSafeInteger(interval.every) || interval.every <= 0) {
    throw new RangeError('custom interval every must be a positive safe integer');
  }

  switch (interval.unit) {
    case 'day':
    case 'week': {
      const lower = parseDateOnly(lowerBound, 'lowerBound');
      const upper = parseDateOnly(upperBound, 'upperBound');
      const intervalDays = interval.every * (interval.unit === 'week' ? 7 : 1);
      const daysSinceStart =
        (lower.epochMilliseconds - start.epochMilliseconds) / millisecondsPerDay;
      const firstStep = Math.max(0, Math.ceil(daysSinceStart / intervalDays));
      const dates: string[] = [];
      for (
        let occurrence =
          start.epochMilliseconds + firstStep * intervalDays * millisecondsPerDay;
        occurrence <= upper.epochMilliseconds;
        occurrence += intervalDays * millisecondsPerDay
      ) {
        dates.push(formatUtcDate(occurrence));
      }
      return dates;
    }
    case 'month': {
      const lower = parseDateOnly(lowerBound, 'lowerBound');
      const upper = parseDateOnly(upperBound, 'upperBound');
      const startMonthIndex = start.year * 12 + start.month - 1;
      const lowerMonthIndex = lower.year * 12 + lower.month - 1;
      const upperMonthIndex = upper.year * 12 + upper.month - 1;
      const firstStep = Math.max(
        0,
        Math.ceil((lowerMonthIndex - startMonthIndex) / interval.every),
      );
      const dates: string[] = [];
      for (
        let monthIndex = startMonthIndex + firstStep * interval.every;
        monthIndex <= upperMonthIndex;
        monthIndex += interval.every
      ) {
        const year = Math.floor(monthIndex / 12);
        const month = (monthIndex % 12) + 1;
        const day = Math.min(dueDay ?? start.day, daysInMonth(year, month));
        const occurrence = formatDateOnly(year, month, day);
        if (occurrence >= lowerBound && occurrence <= upperBound) {
          dates.push(occurrence);
        }
      }
      return dates;
    }
    case 'year': {
      const lower = parseDateOnly(lowerBound, 'lowerBound');
      const upper = parseDateOnly(upperBound, 'upperBound');
      const firstStep = Math.max(
        0,
        Math.ceil((lower.year - start.year) / interval.every),
      );
      const dates: string[] = [];
      for (
        let year = start.year + firstStep * interval.every;
        year <= upper.year;
        year += interval.every
      ) {
        const day = Math.min(dueDay ?? start.day, daysInMonth(year, start.month));
        const occurrence = formatDateOnly(year, start.month, day);
        if (occurrence >= lowerBound && occurrence <= upperBound) {
          dates.push(occurrence);
        }
      }
      return dates;
    }
    default:
      throw new RangeError('custom interval unit must be day, week, month, or year');
  }
}

function generateWeeklyDates(
  start: ParsedDate,
  lowerBound: string,
  upperBound: string,
): string[] {
  const lower = parseDateOnly(lowerBound, 'lowerBound');
  const upper = parseDateOnly(upperBound, 'upperBound');
  const daysSinceStart =
    (lower.epochMilliseconds - start.epochMilliseconds) / millisecondsPerDay;
  const firstOccurrenceOffset = Math.max(0, Math.ceil(daysSinceStart / 7));
  const dates: string[] = [];

  for (
    let occurrence = start.epochMilliseconds +
      firstOccurrenceOffset * 7 * millisecondsPerDay;
    occurrence <= upper.epochMilliseconds;
    occurrence += 7 * millisecondsPerDay
  ) {
    dates.push(formatUtcDate(occurrence));
  }

  return dates;
}

function generateMonthlyDates(
  start: ParsedDate,
  lowerBound: string,
  upperBound: string,
  dueDay?: number,
): string[] {
  const lower = parseDateOnly(lowerBound, 'lowerBound');
  const upper = parseDateOnly(upperBound, 'upperBound');
  const startMonthIndex = start.year * 12 + start.month - 1;
  const firstMonthIndex = Math.max(
    startMonthIndex,
    lower.year * 12 + lower.month - 1,
  );
  const lastMonthIndex = upper.year * 12 + upper.month - 1;
  const dates: string[] = [];

  for (let monthIndex = firstMonthIndex; monthIndex <= lastMonthIndex; monthIndex++) {
    const year = Math.floor(monthIndex / 12);
    const month = (monthIndex % 12) + 1;
    const day = Math.min(dueDay ?? start.day, daysInMonth(year, month));
    const occurrence = formatDateOnly(year, month, day);

    if (occurrence >= lowerBound && occurrence <= upperBound) {
      dates.push(occurrence);
    }
  }

  return dates;
}

function generateAnnualDates(
  start: ParsedDate,
  lowerBound: string,
  upperBound: string,
  dueDay?: number,
): string[] {
  const lower = parseDateOnly(lowerBound, 'lowerBound');
  const upper = parseDateOnly(upperBound, 'upperBound');
  const dates: string[] = [];

  for (let year = Math.max(start.year, lower.year); year <= upper.year; year++) {
    const day = Math.min(dueDay ?? start.day, daysInMonth(year, start.month));
    const occurrence = formatDateOnly(year, start.month, day);

    if (occurrence >= lowerBound && occurrence <= upperBound) {
      dates.push(occurrence);
    }
  }

  return dates;
}

function parseDateOnly(value: string, field: string): ParsedDate {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (match === null) {
    throw new RangeError(`${field} must be a valid ISO date (YYYY-MM-DD)`);
  }

  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (
    month < 1 ||
    month > 12 ||
    day < 1 ||
    day > daysInMonth(year, month)
  ) {
    throw new RangeError(`${field} must be a valid ISO date (YYYY-MM-DD)`);
  }

  const date = new Date(0);
  date.setUTCHours(0, 0, 0, 0);
  date.setUTCFullYear(year, month - 1, day);

  return { year, month, day, epochMilliseconds: date.getTime() };
}

function daysInMonth(year: number, month: number): number {
  if (month === 2) {
    return isLeapYear(year) ? 29 : 28;
  }

  return [4, 6, 9, 11].includes(month) ? 30 : 31;
}

function isLeapYear(year: number): boolean {
  return year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0);
}

function formatDateOnly(year: number, month: number, day: number): string {
  return `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

function formatUtcDate(epochMilliseconds: number): string {
  return new Date(epochMilliseconds).toISOString().slice(0, 10);
}

const millisecondsPerDay = 24 * 60 * 60 * 1000;
