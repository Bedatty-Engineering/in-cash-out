import { z } from 'zod';

const uuidSchema = z.string().uuid();
const dateSchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine((value) => {
  const parsed = new Date(`${value}T00:00:00.000Z`);
  return Number.isFinite(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
});
const limitSchema = z.coerce.number().int().min(1).max(50).default(50);

export const vaultMovementCreateSchema = z.object({
  householdId: uuidSchema,
  description: z.string().trim().min(1).max(160),
  direction: z.enum(['contribution', 'withdrawal']),
  amountCents: z.number().int().safe().positive(),
  movementDate: dateSchema,
  status: z.enum(['planned', 'completed']),
  accountId: uuidSchema.optional().nullable(),
}).strict().superRefine((value, context) => {
  if (value.status === 'completed' && !value.accountId) {
    context.addIssue({ code: z.ZodIssueCode.custom, message: 'Completed Vault movements require an account', path: ['accountId'] });
  }
});

export const vaultMovementUpdateSchema = z.object({
  householdId: uuidSchema,
  description: z.string().trim().min(1).max(160),
  direction: z.enum(['contribution', 'withdrawal']),
  amountCents: z.number().int().safe().positive(),
  movementDate: dateSchema,
  accountId: uuidSchema.nullable(),
}).strict();

export const vaultMovementCompleteSchema = z.object({
  householdId: uuidSchema,
  accountId: uuidSchema,
}).strict();

export const vaultMovementCancelSchema = z.object({
  householdId: uuidSchema,
}).strict();

export const vaultMovementRemoveSchema = z.object({
  householdId: uuidSchema,
}).strict();

export const vaultMovementReverseSchema = z.object({
  householdId: uuidSchema,
  reason: z.string().trim().min(1).max(240),
}).strict();

export const vaultMovementListQuerySchema = z.object({
  householdId: uuidSchema,
  limit: limitSchema,
  cursorCreatedAt: z.string().datetime({ offset: true }).optional(),
  cursorId: uuidSchema.optional(),
}).strict().superRefine((value, context) => {
  if ((value.cursorCreatedAt === undefined) !== (value.cursorId === undefined)) {
    context.addIssue({ code: z.ZodIssueCode.custom, message: 'Both cursor fields must be provided together' });
  }
});

export const vaultMovementHouseholdQuerySchema = z.object({ householdId: uuidSchema }).strict();
export const vaultAuditQuerySchema = z.object({
  householdId: uuidSchema,
  limit: z.coerce.number().int().min(1).max(20).default(20),
  cursorCreatedAt: z.string().datetime({ offset: true }).optional(),
  cursorId: uuidSchema.optional(),
}).strict().superRefine((value, context) => {
  if ((value.cursorCreatedAt === undefined) !== (value.cursorId === undefined)) {
    context.addIssue({ code: z.ZodIssueCode.custom, message: 'Both cursor fields must be provided together' });
  }
});
