import { z } from 'zod';

const calendarDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine((value) => {
  if (value.startsWith('0000-')) return false;
  const date = new Date(`${value}T00:00:00.000Z`);
  return !Number.isNaN(date.valueOf()) && date.toISOString().slice(0, 10) === value;
});
const uuid = z.string().uuid();

export const accountTransferCreateSchema = z.object({
  householdId: uuid,
  kind: z.enum(['asset_transfer', 'card_payment']),
  status: z.enum(['planned', 'pending', 'paid']),
  description: z.string().trim().min(1).max(300),
  amountCents: z.number().int().positive().safe(),
  competence: calendarDate.refine((value) => value.endsWith('-01')),
  effectiveDate: calendarDate,
  sourceAccountId: uuid.optional(),
  destinationAccountId: uuid.optional(),
}).strict().superRefine((value, context) => {
  if (value.status === 'paid' && !value.sourceAccountId) context.addIssue({ code: 'custom', path: ['sourceAccountId'], message: 'Source account required' });
  if (value.status === 'paid' && !value.destinationAccountId) context.addIssue({ code: 'custom', path: ['destinationAccountId'], message: 'Destination account required' });
  if (value.sourceAccountId && value.sourceAccountId === value.destinationAccountId) context.addIssue({ code: 'custom', path: ['destinationAccountId'], message: 'Accounts must differ' });
});

export const accountTransferSettleSchema = z.object({
  effectiveDate: calendarDate,
  sourceAccountId: uuid,
  destinationAccountId: uuid,
}).strict().refine((value) => value.sourceAccountId !== value.destinationAccountId);

export const accountTransferUpdateSchema = z.object({
  kind: z.enum(['asset_transfer', 'card_payment']),
  description: z.string().trim().min(1).max(300),
  amountCents: z.number().int().positive().safe(),
  competence: calendarDate.refine((value) => value.endsWith('-01')),
  effectiveDate: calendarDate,
  sourceAccountId: uuid.optional(),
  destinationAccountId: uuid.optional(),
}).strict().superRefine((value, context) => {
  if (value.sourceAccountId && value.sourceAccountId === value.destinationAccountId) {
    context.addIssue({ code: 'custom', path: ['destinationAccountId'], message: 'Accounts must differ' });
  }
});

export const accountTransferReverseSchema = z.object({ reason: z.string().trim().min(1).max(500) }).strict();
export type AccountTransferCreate = z.infer<typeof accountTransferCreateSchema>;
