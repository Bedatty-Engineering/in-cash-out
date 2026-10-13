import { z } from 'zod';

const uuid = z.string().uuid();
const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine((value) => {
  const parsed = new Date(`${value}T00:00:00.000Z`);
  return Number.isFinite(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
}, 'Date must be a valid calendar date');
const description = z.string().trim().min(1).max(500);
const amountMode = z.enum(['fixed', 'average']).default('fixed');
const responsibleParty = z.enum(['he', 'she', 'shared']);
const intervalUnit = z.enum(['day', 'week', 'month', 'year']);

const recurrenceFields = {
  description,
  transactionType: z.literal('expense'),
  amountMode,
  amountCents: z.number().int().safe().min(0),
  responsibleParty,
  accountId: uuid.nullable().optional(),
  categoryId: uuid.nullable().optional(),
  intervalUnit,
  intervalCount: z.number().int().min(1).max(365),
  startDate: date.optional(),
  dueDay: z.number().int().min(1).max(31).optional(),
  endDate: date.nullable().default(null),
};

export const recurrenceRuleCreateSchema = z.object({
  householdId: uuid,
  ...recurrenceFields,
}).strict().superRefine((value, context) => {
  if (value.startDate === undefined && value.dueDay === undefined) {
    context.addIssue({ code: 'custom', message: 'A due day is required', path: ['dueDay'] });
  }
  if (value.endDate !== null && value.startDate !== undefined && value.endDate < value.startDate) {
    context.addIssue({ code: 'custom', message: 'End date must be on or after start date', path: ['endDate'] });
  }
  if (value.amountMode === 'fixed' && value.amountCents === 0) {
    context.addIssue({ code: 'custom', message: 'Fixed recurrence amounts must be positive', path: ['amountCents'] });
  }
  if (value.amountMode === 'average' && value.amountCents !== 0) {
    context.addIssue({ code: 'custom', message: 'Average recurrence amounts are calculated automatically', path: ['amountCents'] });
  }
});

export const recurrenceRuleUpdateSchema = z.object({
  description: recurrenceFields.description.optional(),
  transactionType: recurrenceFields.transactionType.optional(),
  amountCents: recurrenceFields.amountCents.optional(),
  amountMode: amountMode.optional(),
  responsibleParty: recurrenceFields.responsibleParty.optional(),
  accountId: recurrenceFields.accountId,
  categoryId: recurrenceFields.categoryId,
  intervalUnit: recurrenceFields.intervalUnit.optional(),
  intervalCount: recurrenceFields.intervalCount.optional(),
  startDate: recurrenceFields.startDate.optional(),
  dueDay: recurrenceFields.dueDay,
  endDate: recurrenceFields.endDate.optional(),
  status: z.enum(['active', 'paused']).optional(),
  editScope: z.enum(['occurrence', 'series']).optional(),
  occurrenceId: uuid.optional(),
  accountingPeriod: z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/).optional(),
  confirmOccurrenceOnEditDate: z.boolean().optional(),
}).strict().superRefine((value, context) => {
  const controlFields = new Set(['editScope', 'occurrenceId', 'confirmOccurrenceOnEditDate']);
  const changedFields = Object.keys(value).filter((key) => !controlFields.has(key));
  if (changedFields.length === 0) {
    context.addIssue({ code: 'custom', message: 'At least one field is required' });
  }
  if (value.occurrenceId !== undefined && value.editScope === undefined) {
    context.addIssue({ code: 'custom', message: 'Occurrence edits require an explicit edit scope', path: ['editScope'] });
  }
  if (value.editScope === 'occurrence') {
    if (value.occurrenceId === undefined) {
      context.addIssue({ code: 'custom', message: 'Choose an occurrence to edit', path: ['occurrenceId'] });
    }
    if (value.amountMode !== undefined || value.intervalUnit !== undefined || value.intervalCount !== undefined || value.startDate !== undefined || value.dueDay !== undefined
      || value.endDate !== undefined || value.status !== undefined) {
      context.addIssue({ code: 'custom', message: 'Occurrence edits cannot change the recurrence schedule', path: ['editScope'] });
    }
    if (value.amountCents === 0) {
      context.addIssue({ code: 'custom', message: 'Occurrence amounts must be positive', path: ['amountCents'] });
    }
  }
  if (value.editScope !== 'occurrence' && value.accountingPeriod !== undefined) {
    context.addIssue({ code: 'custom', message: 'Accounting period can only be changed for one occurrence', path: ['accountingPeriod'] });
  }
  if (value.editScope === 'series' && value.status !== undefined && changedFields.length > 1) {
    context.addIssue({ code: 'custom', message: 'Status changes must be sent separately from series edits', path: ['status'] });
  }
  if (value.amountMode === 'fixed' && value.amountCents === 0) {
    context.addIssue({ code: 'custom', message: 'Fixed recurrence amounts must be positive', path: ['amountCents'] });
  }
  if (value.amountMode === 'average' && value.amountCents !== undefined && value.amountCents !== 0) {
    context.addIssue({ code: 'custom', message: 'Average recurrence amounts are calculated automatically', path: ['amountCents'] });
  }
  if (value.editScope === undefined && changedFields.some((key) => key !== 'status')) {
    context.addIssue({ code: 'custom', message: 'Choose whether to edit one occurrence or the series', path: ['editScope'] });
  }
});

export const recurrenceRuleListQuerySchema = z.object({
  householdId: uuid,
  status: z.enum(['active', 'paused']).optional(),
  limit: z.coerce.number().int().min(1).max(100).default(50),
  offset: z.coerce.number().int().min(0).max(10_000).default(0),
}).strict();

export type RecurrenceRuleCreate = z.infer<typeof recurrenceRuleCreateSchema>;
export type RecurrenceRuleUpdate = z.infer<typeof recurrenceRuleUpdateSchema>;
