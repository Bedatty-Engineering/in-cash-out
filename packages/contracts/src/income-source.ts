import { z } from 'zod';

const uuid = z.string().uuid();
const sourceName = z.string().trim().min(1).max(160);
const amountCents = z.number().int().safe().nonnegative();
const deductionItems = z.array(z.object({ title: z.string().trim().min(1).max(100), amountCents }).strict()).max(20).optional();
const companySourceId = uuid.nullable().optional();
const accountId = uuid.nullable().optional();
const monthlyCreditDay = z.number().int().min(1).max(31).optional();
const incomeCalculationFields = {
  monthlyGrossAmountCents: amountCents.nullable().optional(),
  monthlyDeductionsAmountCents: amountCents.nullable().optional(),
  monthlyDeductionItems: deductionItems,
  netCalculationMode: z.enum(['manual', 'gross_minus_deductions']).optional(),
};

const participantSource = z.object({
  householdId: uuid,
  name: sourceName,
  sourceKind: z.literal('participant'),
  participantUserId: uuid,
  category: z.literal('PF'),
  monthlyNetAmountCents: amountCents,
  ...incomeCalculationFields,
  thirteenthNetAmountCents: amountCents,
  payingCompanySourceId: companySourceId,
  accountId,
  monthlyCreditDay,
}).strict();

const companySource = z.object({
  householdId: uuid,
  name: sourceName,
  sourceKind: z.literal('company'),
  category: z.literal('PJ'),
  monthlyNetAmountCents: amountCents,
  ...incomeCalculationFields,
  accountId,
  monthlyCreditDay,
}).strict();

export const incomeSourceCreateSchema = z.discriminatedUnion('sourceKind', [participantSource, companySource]).superRefine((value, context) => {
  const itemTotal = value.monthlyDeductionItems?.reduce((total, item) => total + BigInt(item.amountCents), 0n);
  if (itemTotal !== undefined && itemTotal > BigInt(Number.MAX_SAFE_INTEGER)) {
    context.addIssue({ code: 'custom', path: ['monthlyDeductionItems'], message: 'The deduction total exceeds the supported amount.' });
    return;
  }
  if (itemTotal !== undefined && value.monthlyDeductionsAmountCents != null && itemTotal !== BigInt(value.monthlyDeductionsAmountCents)) {
    context.addIssue({ code: 'custom', path: ['monthlyDeductionItems'], message: 'Deduction items must sum to the monthly deduction amount.' });
  }
  if (value.netCalculationMode !== 'gross_minus_deductions') return;
  const grossAmount = value.monthlyGrossAmountCents;
  const deductionsAmount = itemTotal === undefined ? BigInt(value.monthlyDeductionsAmountCents ?? 0) : itemTotal;
  const expectedNet = grossAmount == null ? undefined : BigInt(grossAmount) - deductionsAmount;
  if (grossAmount == null || expectedNet === undefined || expectedNet < 0 || BigInt(value.monthlyNetAmountCents) !== expectedNet) {
    context.addIssue({ code: 'custom', message: 'Automatically calculated net income must equal gross income minus deductions.' });
  }
});

export const incomeSourceUpdateSchema = z.object({
  name: sourceName.optional(),
  monthlyNetAmountCents: amountCents.optional(),
  monthlyGrossAmountCents: amountCents.nullable().optional(),
  monthlyDeductionsAmountCents: amountCents.nullable().optional(),
  monthlyDeductionItems: deductionItems,
  netCalculationMode: z.enum(['manual', 'gross_minus_deductions']).optional(),
  thirteenthNetAmountCents: amountCents.optional(),
  payingCompanySourceId: companySourceId,
  accountId,
  monthlyCreditDay,
}).strict().refine((value) => Object.keys(value).length > 0).superRefine((value, context) => {
  if (value.monthlyDeductionItems === undefined || value.monthlyDeductionsAmountCents === undefined) return;
  const itemTotal = value.monthlyDeductionItems.reduce((total, item) => total + BigInt(item.amountCents), 0n);
  if (itemTotal > BigInt(Number.MAX_SAFE_INTEGER) || itemTotal !== BigInt(value.monthlyDeductionsAmountCents ?? 0)) {
    context.addIssue({ code: 'custom', path: ['monthlyDeductionItems'], message: 'Deduction items must sum to the monthly deduction amount.' });
  }
});

export const incomeSourceQuerySchema = z.object({
  householdId: uuid,
  limit: z.coerce.number().int().min(1).max(100).default(50),
  offset: z.coerce.number().int().min(0).max(10_000).default(0),
}).strict();

export type IncomeSourceCreate = z.infer<typeof incomeSourceCreateSchema>;
export type IncomeSourceUpdate = z.infer<typeof incomeSourceUpdateSchema>;
