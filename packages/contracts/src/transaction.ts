import { z } from 'zod';

const competenceSchema = z
  .string()
  .regex(/^\d{4}-(0[1-9]|1[0-2])$/, 'Competence must use YYYY-MM');

function brazilToday(): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo' }).format(new Date());
}

function brazilDateTime(value: string): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo' }).format(new Date(value));
}

export const settledAtSchema = z.string().datetime().refine(
  (value) => brazilDateTime(value) <= brazilToday(),
  'Settlement date cannot be in the future',
);

const transactionBaseSchema = z.object({
  type: z.enum(['income', 'expense', 'transfer', 'contribution', 'withdrawal']),
  paymentMethod: z.enum(['pix', 'food_benefit_card', 'credit_card', 'other']).nullable().optional(),
  amountCents: z.number().int().safe().positive(),
  competence: competenceSchema,
});

const paidTransactionSchema = transactionBaseSchema.extend({
  status: z.literal('paid'),
  settledAt: settledAtSchema,
});

const nonPaidTransactionSchema = transactionBaseSchema.extend({
  status: z.enum(['planned', 'pending', 'cancelled', 'carried_over']),
  settledAt: z.string().datetime().optional(),
});

export const transactionSchema = z.discriminatedUnion('status', [
  paidTransactionSchema,
  nonPaidTransactionSchema,
]);

export type Transaction = z.infer<typeof transactionSchema>;

const uuidSchema = z.string().uuid();
const dateSchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine((value) => {
  const parsed = new Date(`${value}T00:00:00.000Z`);
  return Number.isFinite(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
});
const ordinaryTypeSchema = z.enum(['income', 'expense']);
const paymentMethodSchema = z.enum(['pix', 'food_benefit_card', 'credit_card', 'other']);
const sharedFields = {
  householdId: uuidSchema,
  description: z.string().trim().min(1).max(500),
  type: z.enum(['income', 'expense', 'transfer']),
  amountCents: z.number().int().safe().positive(),
  competence: competenceSchema,
  dueDate: dateSchema.nullable().optional(),
  responsibleParty: z.enum(['he', 'she', 'shared']),
  accountId: uuidSchema.nullable().optional(),
  categoryId: uuidSchema.nullable().optional(),
  note: z.string().max(4000).nullable().optional(),
  paymentMethod: paymentMethodSchema.nullable().optional(),
};

const transactionCreateBaseSchema = z.discriminatedUnion('status', [
  z.object({ ...sharedFields, status: z.literal('paid'), settledAt: settledAtSchema }).strict(),
  z.object({ ...sharedFields, status: z.enum(['planned', 'pending', 'cancelled']), settledAt: z.string().datetime().nullable().optional() }).strict(),
]);

export const transactionCreateSchema = transactionCreateBaseSchema.superRefine((value, context) => {
  if (value.type === 'transfer' && value.paymentMethod !== 'pix') {
    context.addIssue({ code: z.ZodIssueCode.custom, path: ['paymentMethod'], message: 'Pix outflows require the Pix payment method' });
  }
  if (value.status === 'paid' && value.type !== 'transfer' && value.accountId == null) {
    context.addIssue({ code: z.ZodIssueCode.custom, path: ['accountId'], message: 'Paid ordinary transactions require an account' });
  }
});

export const transactionUpdateSchema = z.object({
  description: sharedFields.description.optional(),
  type: ordinaryTypeSchema.optional(),
  amountCents: sharedFields.amountCents.optional(),
  competence: competenceSchema.optional(),
  dueDate: dateSchema.nullable().optional(),
  status: z.enum(['planned', 'pending', 'paid', 'cancelled']).optional(),
  settledAt: settledAtSchema.nullable().optional(),
  responsibleParty: sharedFields.responsibleParty.optional(),
  accountId: uuidSchema.nullable().optional(),
  categoryId: uuidSchema.nullable().optional(),
  note: sharedFields.note.optional(),
  paymentMethod: paymentMethodSchema.nullable().optional(),
}).strict().refine((value) => Object.keys(value).length > 0);

export const transactionListQuerySchema = z.object({
  householdId: uuidSchema,
  competence: competenceSchema.optional(),
  responsibleParty: sharedFields.responsibleParty.optional(),
  accountId: uuidSchema.optional(),
  categoryId: uuidSchema.optional(),
  status: z.enum(['planned', 'pending', 'paid', 'cancelled', 'carried_over']).optional(),
  type: z.enum(['income', 'expense', 'transfer', 'contribution', 'withdrawal']).optional(),
  paymentMethod: paymentMethodSchema.optional(),
  limit: z.coerce.number().int().min(1).max(100).default(50),
  offset: z.coerce.number().int().min(0).max(10_000).default(0),
}).strict();

export type TransactionCreate = z.infer<typeof transactionCreateSchema>;
export type TransactionUpdate = z.infer<typeof transactionUpdateSchema>;
