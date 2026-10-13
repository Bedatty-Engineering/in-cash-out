export interface InstallmentForCancellation {
  readonly number: number;
  readonly dueDate: string;
  readonly isPaid: boolean;
}

export function generateInstallmentDueDates(
  firstDueDate: string,
  installmentCount: number,
): string[] {
  validateDate(firstDueDate, 'firstDueDate');
  if (!Number.isSafeInteger(installmentCount) || installmentCount <= 0) {
    throw new RangeError('installmentCount must be a positive safe integer');
  }

  const [yearPart, monthPart, dayPart] = firstDueDate.split('-');
  const year = Number(yearPart);
  const month = Number(monthPart);
  const day = Number(dayPart);
  const firstMonthIndex = year * 12 + month - 1;
  const dates: string[] = [];

  for (let index = 0; index < installmentCount; index++) {
    const monthIndex = firstMonthIndex + index;
    const occurrenceYear = Math.floor(monthIndex / 12);
    const occurrenceMonth = (monthIndex % 12) + 1;
    const occurrenceDay = Math.min(
      day,
      daysInMonth(occurrenceYear, occurrenceMonth),
    );
    dates.push(
      `${String(occurrenceYear).padStart(4, '0')}-${String(occurrenceMonth).padStart(2, '0')}-${String(occurrenceDay).padStart(2, '0')}`,
    );
  }

  return dates;
}

export function allocateInstallmentAmounts(
  totalAmountCents: number,
  installmentCount: number,
): number[] {
  if (!Number.isSafeInteger(totalAmountCents) || totalAmountCents <= 0) {
    throw new RangeError('totalAmountCents must be a positive safe integer');
  }
  if (!Number.isSafeInteger(installmentCount) || installmentCount <= 0) {
    throw new RangeError('installmentCount must be a positive safe integer');
  }
  if (totalAmountCents < installmentCount) {
    throw new RangeError(
      'totalAmountCents must be at least installmentCount to keep each installment positive',
    );
  }

  const equalAmount = Math.floor(totalAmountCents / installmentCount);
  const remainder = totalAmountCents % installmentCount;
  return Array.from({ length: installmentCount }, (_, index) =>
    index === installmentCount - 1 ? equalAmount + remainder : equalAmount,
  );
}

export function allocateRemainingInstallmentAmounts(
  totalAmountCents: number,
  preservedAmountsCents: readonly number[],
  eligibleInstallmentCount: number,
): number[] {
  if (!Number.isSafeInteger(totalAmountCents) || totalAmountCents <= 0) {
    throw new RangeError('totalAmountCents must be a positive safe integer');
  }
  const preservedTotalCents = preservedAmountsCents.reduce((total, amount) => {
    if (!Number.isSafeInteger(amount) || amount <= 0) {
      throw new RangeError('preserved installment amounts must be positive safe integers');
    }
    const nextTotal = total + amount;
    if (!Number.isSafeInteger(nextTotal)) {
      throw new RangeError('preserved installment total exceeds the supported safe integer range');
    }
    return nextTotal;
  }, 0);
  return allocateInstallmentAmounts(totalAmountCents - preservedTotalCents, eligibleInstallmentCount);
}

export function getFutureUnpaidInstallmentNumbers(
  installments: readonly InstallmentForCancellation[],
  effectiveDate: string,
): number[] {
  validateDate(effectiveDate, 'effectiveDate');

  return installments
    .filter((installment) => {
      validateDate(installment.dueDate, 'dueDate');
      if (!Number.isSafeInteger(installment.number) || installment.number <= 0) {
        throw new RangeError('installment number must be a positive safe integer');
      }
      return !installment.isPaid && installment.dueDate > effectiveDate;
    })
    .map((installment) => installment.number)
    .sort((first, second) => first - second);
}

function validateDate(value: string, field: string): void {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (match === null) throw new RangeError(`${field} must be a valid ISO date (YYYY-MM-DD)`);

  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const date = new Date(0);
  date.setUTCHours(0, 0, 0, 0);
  date.setUTCFullYear(year, month - 1, day);
  if (
    month < 1 ||
    month > 12 ||
    day < 1 ||
    date.getUTCFullYear() !== year ||
    date.getUTCMonth() !== month - 1 ||
    date.getUTCDate() !== day
  ) {
    throw new RangeError(`${field} must be a valid ISO date (YYYY-MM-DD)`);
  }
}

function daysInMonth(year: number, month: number): number {
  if (month === 2) {
    return year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0) ? 29 : 28;
  }

  return [4, 6, 9, 11].includes(month) ? 30 : 31;
}
