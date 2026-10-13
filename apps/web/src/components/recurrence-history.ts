const scheduleUnits = new Set(['day', 'week', 'month', 'year']);

function isCalendarDate(value: unknown): value is string {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const parsed = new Date(`${value}T00:00:00.000Z`);
  return Number.isFinite(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
}

export function describePreviousSchedule(snapshot: Record<string, unknown>): string {
  const count = snapshot['intervalCount'];
  const unit = snapshot['intervalUnit'];
  const startDate = snapshot['startDate'];
  if (typeof count !== 'number' || !Number.isInteger(count) || count < 1
    || typeof unit !== 'string' || !scheduleUnits.has(unit) || !isCalendarDate(startDate)) {
    return 'Previous schedule details unavailable.';
  }

  const formattedDate = new Date(`${startDate}T00:00:00.000Z`).toLocaleDateString('en-US', {
    day: 'numeric', month: 'long', timeZone: 'UTC', year: 'numeric',
  });
  return `Previous schedule: Every ${count} ${unit}${count === 1 ? '' : 's'}, from ${formattedDate}`;
}
