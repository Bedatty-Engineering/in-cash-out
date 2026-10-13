import { z } from 'zod';

const uuidSchema = z.string().uuid();
function brazilToday(): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo' }).format(new Date());
}

const dateSchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine((value) => {
  const parsed = new Date(`${value}T00:00:00.000Z`);
  return Number.isFinite(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
}).refine((value) => value <= brazilToday(), 'Investment dates cannot be in the future');
const positiveCents = z.number().int().safe().positive();
const reasonSchema = z.string().trim().min(1).max(240);
const institutionNameSchema = z.string().trim().min(1).max(160);
const movementBase = {
  householdId: uuidSchema,
  movementDate: dateSchema,
  reason: reasonSchema,
  status: z.enum(['planned', 'completed']).default('completed'),
};

export const investmentOpeningCreateSchema = z.object({
  householdId: uuidSchema,
  asOfDate: dateSchema,
  balanceCents: z.number().int().safe().nonnegative(),
}).strict();

export const investmentMovementCreateSchema = z.discriminatedUnion('kind', [
  z.object({
    ...movementBase,
    kind: z.literal('contribution'),
    amountCents: positiveCents,
    investmentName: z.string().trim().min(1).max(160),
    institutionName: institutionNameSchema.optional(),
    sourceAccountId: uuidSchema.optional(),
  }).strict(),
  z.object({
    ...movementBase,
    kind: z.literal('withdrawal'),
    amountCents: positiveCents,
    investmentName: z.string().trim().min(1).max(160).optional(),
    institutionName: institutionNameSchema.optional(),
    destinationAccountId: uuidSchema.optional(),
  }).strict(),
  z.object({
    ...movementBase,
    kind: z.literal('valuation_adjustment'),
    amountCents: z.number().int().safe().refine((value) => value !== 0),
  }).strict(),
]).superRefine((movement, context) => {
  if (movement.status !== 'completed' || movement.kind === 'valuation_adjustment') return;
  const accountId = movement.kind === 'contribution' ? movement.sourceAccountId : movement.destinationAccountId;
  if (accountId === undefined) context.addIssue({ code: z.ZodIssueCode.custom, path: [movement.kind === 'contribution' ? 'sourceAccountId' : 'destinationAccountId'], message: 'A completed movement requires a financial account' });
});

export const investmentMovementCompleteSchema = z.object({
  householdId: uuidSchema,
  accountId: uuidSchema.optional(),
}).strict();

export const investmentMovementReverseSchema = z.object({
  householdId: uuidSchema,
  reason: reasonSchema,
}).strict();

export const investmentMovementRemoveSchema = z.object({
  householdId: uuidSchema,
}).strict();

export const investmentListQuerySchema = z.object({
  householdId: uuidSchema,
  limit: z.coerce.number().int().min(1).max(50).default(50),
  cursorCreatedAt: z.string().datetime({ offset: true }).optional(),
  cursorId: uuidSchema.optional(),
}).strict().superRefine((value, context) => {
  if ((value.cursorCreatedAt === undefined) !== (value.cursorId === undefined)) {
    context.addIssue({ code: z.ZodIssueCode.custom, message: 'Both cursor fields must be provided together' });
  }
});
