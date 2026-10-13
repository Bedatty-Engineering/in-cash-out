import { describe, expect, it } from 'vitest';

import { incomeSourceCreateSchema, incomeSourceUpdateSchema } from '../src/income-source.js';

const householdId = '10000000-0000-4000-8000-000000000001';
const participantUserId = '20000000-0000-4000-8000-000000000001';

describe('income source contracts', () => {
  it('accepts participant PF sources with independently entered net amounts', () => {
    expect(incomeSourceCreateSchema.parse({
      householdId,
      name: 'Sample participant',
      sourceKind: 'participant',
      participantUserId,
      category: 'PF',
      monthlyNetAmountCents: 450_000,
      thirteenthNetAmountCents: 450_000,
      payingCompanySourceId: '30000000-0000-4000-8000-000000000001',
    })).toMatchObject({ category: 'PF', thirteenthNetAmountCents: 450_000, payingCompanySourceId: '30000000-0000-4000-8000-000000000001' });
  });

  it('accepts an optional account destination for monthly salary credits', () => {
    const accountId = '40000000-0000-4000-8000-000000000001';
    expect(incomeSourceCreateSchema.parse({
      householdId,
      name: 'Sample participant',
      sourceKind: 'participant',
      participantUserId,
      category: 'PF',
      monthlyNetAmountCents: 450_000,
      thirteenthNetAmountCents: 450_000,
      accountId,
    })).toMatchObject({ accountId });
    expect(incomeSourceUpdateSchema.parse({ accountId: null })).toEqual({ accountId: null });
  });

  it('accepts monthly credit days from 1 through 31 and rejects invalid days', () => {
    const company = {
      householdId,
      name: 'Sample company',
      sourceKind: 'company' as const,
      category: 'PJ' as const,
      monthlyNetAmountCents: 800_000,
      monthlyCreditDay: 15,
    };
    expect(incomeSourceCreateSchema.parse(company)).toMatchObject({ monthlyCreditDay: 15 });
    expect(incomeSourceUpdateSchema.parse({ monthlyCreditDay: 31 })).toEqual({ monthlyCreditDay: 31 });
    expect(incomeSourceCreateSchema.safeParse({ ...company, monthlyCreditDay: 0 }).success).toBe(false);
    expect(incomeSourceUpdateSchema.safeParse({ monthlyCreditDay: 32 }).success).toBe(false);
  });

  it('accepts automatic gross-minus-deductions calculation for PF and PJ sources', () => {
    const automaticParticipant = incomeSourceCreateSchema.safeParse({
      householdId,
      name: 'Sample participant',
      sourceKind: 'participant',
      participantUserId,
      category: 'PF',
      monthlyGrossAmountCents: 500_000,
      monthlyDeductionsAmountCents: 55_000,
      monthlyNetAmountCents: 445_000,
      netCalculationMode: 'gross_minus_deductions',
      thirteenthNetAmountCents: 0,
    });
    expect(automaticParticipant.success).toBe(true);

    const automaticCompany = incomeSourceCreateSchema.safeParse({
      householdId,
      name: 'Sample company',
      sourceKind: 'company',
      category: 'PJ',
      monthlyGrossAmountCents: 1_900_000,
      monthlyDeductionsAmountCents: 100_000,
      monthlyNetAmountCents: 1_800_000,
      netCalculationMode: 'gross_minus_deductions',
    });
    expect(automaticCompany.success).toBe(true);
  });

  it('accepts titled deduction items whose sum matches the monthly deduction amount', () => {
    const result = incomeSourceCreateSchema.safeParse({
      householdId,
      name: 'Sample participant',
      sourceKind: 'participant',
      participantUserId,
      category: 'PF',
      monthlyGrossAmountCents: 500_000,
      monthlyDeductionsAmountCents: 60_000,
      monthlyDeductionItems: [
        { title: 'Income tax', amountCents: 45_000 },
        { title: 'Health plan', amountCents: 15_000 },
      ],
      monthlyNetAmountCents: 440_000,
      netCalculationMode: 'gross_minus_deductions',
      thirteenthNetAmountCents: 0,
    });
    expect(result.success).toBe(true);
  });

  it('rejects blank deduction titles and item totals that differ from the aggregate', () => {
    const base = {
      householdId,
      name: 'Sample company',
      sourceKind: 'company' as const,
      category: 'PJ' as const,
      monthlyGrossAmountCents: 500_000,
      monthlyDeductionsAmountCents: 60_000,
      monthlyNetAmountCents: 440_000,
      netCalculationMode: 'gross_minus_deductions' as const,
    };
    expect(incomeSourceCreateSchema.safeParse({ ...base, monthlyDeductionItems: [{ title: '  ', amountCents: 60_000 }] }).success).toBe(false);
    expect(incomeSourceCreateSchema.safeParse({ ...base, monthlyDeductionItems: [{ title: 'Income tax', amountCents: 59_999 }] }).success).toBe(false);
    expect(incomeSourceCreateSchema.safeParse({ ...base, monthlyDeductionItems: Array.from({ length: 21 }, (_, index) => ({ title: `Deduction ${index}`, amountCents: 0 })) }).success).toBe(false);
  });

  it('rejects an automatically calculated net amount that does not match gross less deductions', () => {
    expect(incomeSourceCreateSchema.safeParse({
      householdId,
      name: 'Sample participant',
      sourceKind: 'participant',
      participantUserId,
      category: 'PF',
      monthlyGrossAmountCents: 500_000,
      monthlyDeductionsAmountCents: 55_000,
      monthlyNetAmountCents: 450_000,
      netCalculationMode: 'gross_minus_deductions',
      thirteenthNetAmountCents: 0,
    }).success).toBe(false);
  });

  it('accepts an independent company PJ source without a 13th salary field', () => {
    expect(incomeSourceCreateSchema.parse({
      householdId,
      name: 'Sample company',
      sourceKind: 'company',
      category: 'PJ',
      monthlyNetAmountCents: 800_000,
    })).toMatchObject({ category: 'PJ', sourceKind: 'company' });
    expect(incomeSourceCreateSchema.safeParse({
      householdId,
      name: 'Sample company',
      sourceKind: 'company',
      category: 'PJ',
      monthlyNetAmountCents: 800_000,
      payingCompanySourceId: '30000000-0000-4000-8000-000000000001',
    }).success).toBe(false);
  });

  it('rejects mismatched categories, invalid amounts, and empty updates', () => {
    expect(incomeSourceCreateSchema.safeParse({ householdId, name: 'Person', sourceKind: 'participant', participantUserId, category: 'PJ', monthlyNetAmountCents: 1, thirteenthNetAmountCents: 1 }).success).toBe(false);
    expect(incomeSourceCreateSchema.safeParse({ householdId, name: 'Company', sourceKind: 'company', category: 'PF', monthlyNetAmountCents: 1 }).success).toBe(false);
    expect(incomeSourceCreateSchema.safeParse({ householdId, name: 'Person', sourceKind: 'participant', participantUserId, category: 'PF', monthlyNetAmountCents: -1, thirteenthNetAmountCents: 1 }).success).toBe(false);
    expect(incomeSourceCreateSchema.safeParse({ householdId, name: 'Person', sourceKind: 'participant', participantUserId, category: 'PF', monthlyNetAmountCents: 0, thirteenthNetAmountCents: 0 }).success).toBe(true);
    expect(incomeSourceUpdateSchema.parse({ payingCompanySourceId: null })).toEqual({ payingCompanySourceId: null });
    expect(incomeSourceUpdateSchema.safeParse({}).success).toBe(false);
  });
});
