import { z } from 'zod';

const uuidSchema = z.string().uuid();
const dateSchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine((value) => {
  const parsed = new Date(`${value}T00:00:00.000Z`);
  return Number.isFinite(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
});

export const fundPixAdvanceCreateSchema = z.object({
  householdId: uuidSchema,
  description: z.string().trim().min(1).max(160),
  counterpartyName: z.string().trim().min(1).max(120),
  principalCents: z.number().int().safe().positive(),
  advanceDate: dateSchema,
  dueDate: dateSchema.nullable(),
  sourceAccountId: uuidSchema,
}).strict();

export const fundPixAdvanceUpdateSchema = z.object({
  householdId: uuidSchema,
  description: z.string().trim().min(1).max(160),
  counterpartyName: z.string().trim().min(1).max(120),
  principalCents: z.number().int().safe().positive(),
  advanceDate: dateSchema,
  dueDate: dateSchema.nullable(),
  sourceAccountId: uuidSchema,
}).strict();

export const fundPixRepaymentCreateSchema = z.object({
  householdId: uuidSchema,
  amountCents: z.number().int().safe().positive(),
  paidAt: dateSchema,
  destinationAccountId: uuidSchema,
}).strict();

export const fundPixRepaymentReverseSchema = z.object({
  householdId: uuidSchema,
  reason: z.string().trim().min(1).max(240),
}).strict();

export const fundPixCancelSchema = z.object({
  householdId: uuidSchema,
  reason: z.string().trim().min(1).max(240),
}).strict();

export const fundPixPermanentDeleteSchema = z.object({ householdId: uuidSchema }).strict();

export const fundPixListQuerySchema = z.object({
  householdId: uuidSchema,
  limit: z.coerce.number().int().min(1).max(50).default(50),
  cursorCreatedAt: z.string().datetime({ offset: true }).optional(),
  cursorId: uuidSchema.optional(),
}).strict().superRefine((value, context) => {
  if ((value.cursorCreatedAt === undefined) !== (value.cursorId === undefined)) {
    context.addIssue({ code: z.ZodIssueCode.custom, message: 'Both cursor fields must be provided together' });
  }
});

export const fundPixAuditQuerySchema = z.object({
  householdId: uuidSchema,
  limit: z.coerce.number().int().min(1).max(20).default(20),
  cursorCreatedAt: z.string().datetime({ offset: true }).optional(),
  cursorId: uuidSchema.optional(),
}).strict().superRefine((value, context) => {
  if ((value.cursorCreatedAt === undefined) !== (value.cursorId === undefined)) {
    context.addIssue({ code: z.ZodIssueCode.custom, message: 'Both cursor fields must be provided together' });
  }
});
