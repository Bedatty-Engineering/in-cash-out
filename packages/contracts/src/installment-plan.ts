import { z } from 'zod';

const uuid = z.string().uuid();
const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine((value) => {
  const parsed = new Date(`${value}T00:00:00.000Z`);
  return Number.isFinite(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
}, 'Date must be a valid calendar date');

export const installmentPlanCreateSchema = z.object({
  householdId: uuid,
  description: z.string().trim().min(1).max(200),
  totalAmountCents: z.number().int().safe().min(2),
  installmentCount: z.number().int().min(2).max(120),
  purchaseDate: date,
  firstDueDate: date,
  responsibleParty: z.enum(['he', 'she', 'shared']),
  accountId: uuid.nullable().optional(),
  categoryId: uuid.nullable().optional(),
  note: z.string().max(2_000).nullable().optional(),
  initialStatus: z.enum(['planned', 'pending']),
}).strict().refine((value) => value.totalAmountCents >= value.installmentCount, {
  message: 'Each installment must be at least one cent',
  path: ['totalAmountCents'],
});

export const installmentPlanListQuerySchema = z.object({
  householdId: uuid,
  limit: z.coerce.number().int().min(1).max(50).default(20),
  cursorCreatedAt: z.string().datetime({ offset: true }).optional(),
  cursorId: uuid.optional(),
}).strict().superRefine((value, context) => {
  if ((value.cursorCreatedAt === undefined) !== (value.cursorId === undefined)) {
    context.addIssue({ code: 'custom', message: 'Both cursor fields must be provided together' });
  }
});

export const installmentPlanHouseholdQuerySchema = z.object({ householdId: uuid }).strict();

export const installmentOccurrenceUpdateSchema = z.object({
  dueDate: date.optional(),
  competence: z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/).optional(),
  amountCents: z.number().int().safe().positive().optional(),
  editScope: z.enum(['occurrence', 'series']).optional(),
}).strict().superRefine((value, context) => {
  if (value.dueDate === undefined && value.competence === undefined && value.amountCents === undefined) {
    context.addIssue({ code: 'custom', message: 'At least one installment field must be updated' });
  }
  if ((value.dueDate !== undefined) !== (value.editScope !== undefined)) {
    context.addIssue({ code: 'custom', message: 'Due-date changes require an explicit edit scope' });
  }
});

export const installmentPlanTotalUpdateSchema = z.object({
  totalAmountCents: z.number().int().safe().min(1),
}).strict();

export type InstallmentPlanCreate = z.infer<typeof installmentPlanCreateSchema>;
