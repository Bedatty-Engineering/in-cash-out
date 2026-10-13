import { z } from 'zod';

const nonEmptyText = z.string().trim().min(1).max(160);
const uuid = z.string().uuid();
const safeCents = z.number().int().safe();
const calendarDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine((value) => {
  if (value.startsWith('0000-')) return false;
  const date = new Date(`${value}T00:00:00.000Z`);
  return !Number.isNaN(date.valueOf()) && date.toISOString().slice(0, 10) === value;
});

export const accountBalanceClassSchema = z.enum(['asset', 'credit_card_liability']);

export const accountOpeningSchema = z.object({
  asOfDate: calendarDate,
  balanceCents: safeCents,
}).strict();

export const accountManualMovementCreateSchema = z.object({
  householdId: uuid,
  kind: z.enum(['increase', 'decrease']),
  amountCents: safeCents.positive(),
  effectiveDate: calendarDate,
  description: nonEmptyText,
}).strict();

export const accountManualMovementReverseSchema = z.object({
  householdId: uuid,
  reason: z.string().trim().min(1).max(240),
}).strict();


export const accountCreateSchema = z.object({
  householdId: uuid,
  name: nonEmptyText,
  balanceClass: accountBalanceClassSchema.optional(),
  type: nonEmptyText,
}).strict();

export const accountUpdateSchema = z.object({
  active: z.boolean().optional(),
  name: nonEmptyText.optional(),
  balanceClass: accountBalanceClassSchema.optional(),
  type: nonEmptyText.optional(),
}).strict().refine((value) => Object.keys(value).length > 0);

export const accountQuerySchema = z.object({
  householdId: uuid,
  limit: z.coerce.number().int().min(1).max(100).default(50),
  offset: z.coerce.number().int().min(0).max(10_000).default(0),
}).strict();

export type AccountCreate = z.infer<typeof accountCreateSchema>;
export type AccountUpdate = z.infer<typeof accountUpdateSchema>;
export type AccountOpening = z.infer<typeof accountOpeningSchema>;
export type AccountManualMovementCreate = z.infer<typeof accountManualMovementCreateSchema>;
export type AccountManualMovementReverse = z.infer<typeof accountManualMovementReverseSchema>;
