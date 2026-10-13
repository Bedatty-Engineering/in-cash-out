import { describe, expect, it } from 'vitest';

import { describePreviousSchedule } from '../../src/components/recurrence-history.js';

describe('previous recurrence schedule descriptions', () => {
  it('describes a complete valid schedule snapshot', () => {
    expect(describePreviousSchedule({ intervalCount: 1, intervalUnit: 'month', startDate: '2026-01-31' }))
      .toBe('Previous schedule: Every 1 month, from January 31, 2026');
  });

  it('does not invent a schedule when snapshot fields are missing or invalid', () => {
    expect(describePreviousSchedule({ startDate: '2026-01-31' })).toBe('Previous schedule details unavailable.');
    expect(describePreviousSchedule({ intervalCount: 1, intervalUnit: 'month', startDate: '2026-02-30' }))
      .toBe('Previous schedule details unavailable.');
  });
});
