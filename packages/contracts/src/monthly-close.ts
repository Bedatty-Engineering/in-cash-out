import { z } from 'zod';
import { settledAtSchema } from './transaction.ts';

const cents = z.number().int().safe();
const identifier = z.string().uuid();
const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);

export const monthlyClosePreviewQuerySchema = z.object({
  householdId: identifier,
  competence: z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/),
}).strict();

const ordinaryItem = z.object({
  id: identifier,
  type: z.enum(['income', 'expense']),
  description: z.string(),
  amountCents: cents.positive(),
  accountId: identifier.nullable(),
  paymentMethod: z.enum(['pix', 'food_benefit_card', 'credit_card', 'other']).nullable(),
  dueDate: date.nullable(),
}).strict();

const statusBucket = z.object({ count: z.number().int().nonnegative(), items: z.array(ordinaryItem) })
  .strict().refine((bucket) => bucket.count === bucket.items.length);

const account = z.object({
  id: identifier,
  name: z.string(),
  active: z.boolean(),
  deleted: z.boolean(),
  balanceClass: z.string().nullable(),
  opening: z.object({ id: identifier, asOfDate: date, balanceCents: cents }).strict().nullable(),
  balanceCents: cents.nullable(),
  blocker: z.enum(['unclassified', 'unconfirmed', 'opening_after_period', 'unsupported_class']).nullable(),
}).strict();

const blocker = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('account_unclassified'), accountId: identifier }).strict(),
  z.object({ kind: z.literal('account_unconfirmed'), accountId: identifier }).strict(),
  z.object({ kind: z.literal('account_opening_after_period'), accountId: identifier }).strict(),
  z.object({ kind: z.literal('account_unsupported_class'), accountId: identifier }).strict(),
  z.object({ kind: z.literal('legacy_paid_without_account'), transactionId: identifier }).strict(),
  z.object({ kind: z.literal('planned'), transactionId: identifier }).strict(),
  z.object({ kind: z.literal('pending'), transactionId: identifier }).strict(),
]);

export const monthlyClosePreviewResponseSchema = z.object({
  householdId: identifier,
  competence: z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/),
  canClose: z.boolean(),
  blockers: z.array(blocker),
  ordinary: z.object({
    totalIncomeCents: cents.nonnegative(),
    totalExpenseCents: cents.nonnegative(),
    resultCents: cents,
    statuses: z.object({
      paid: statusBucket,
      cancelled: statusBucket,
      planned: statusBucket,
      pending: statusBucket,
    }).strict(),
  }).strict(),
  accounts: z.array(account),
  stocks: z.object({
    vaultBalanceCents: cents,
    investmentBalanceCents: cents.nullable(),
    loanOutstandingPrincipalCents: cents.nonnegative(),
  }).strict(),
  food: z.object({
    limitCents: cents.positive().nullable(),
    paidConsumptionCents: cents.nonnegative(),
    rollsOver: z.literal(false),
  }).strict(),
}).strict().superRefine((value, context) => {
  if (value.canClose !== (value.blockers.length === 0)) {
    context.addIssue({ code: z.ZodIssueCode.custom, path: ['canClose'], message: 'Close readiness must match blockers' });
  }
});

export type MonthlyClosePreviewResponse = z.infer<typeof monthlyClosePreviewResponseSchema>;

const decisionBase = {
  householdId: identifier,
  transactionId: identifier,
  competence: monthlyClosePreviewQuerySchema.shape.competence,
};

export const monthlyCloseDecisionInputSchema = z.discriminatedUnion('action', [
  z.object({ ...decisionBase, action: z.literal('confirm') }).strict(),
  z.object({ ...decisionBase, action: z.literal('pay'), settledAt: settledAtSchema }).strict(),
  z.object({ ...decisionBase, action: z.literal('cancel') }).strict(),
  z.object({ ...decisionBase, action: z.literal('carry_over') }).strict(),
]);

export type MonthlyCloseDecisionInput = z.infer<typeof monthlyCloseDecisionInputSchema>;

export const monthlyClosePeriodInputSchema = monthlyClosePreviewQuerySchema;

export const monthlyCloseReopenInputSchema = monthlyClosePreviewQuerySchema.extend({
  reason: z.string().trim().min(1).max(2000),
}).strict();

export const monthlyCloseRevisionResponseSchema = z.object({
  id: identifier,
  householdId: identifier,
  competence: monthlyClosePreviewQuerySchema.shape.competence,
  revision: z.number().int().positive(),
  closedBy: identifier,
  closedAt: z.string().datetime({ offset: true }),
  reopenedAt: z.string().datetime({ offset: true }).nullable(),
  reopenReason: z.string().nullable(),
  reopenedBy: identifier.nullable(),
  snapshot: monthlyClosePreviewResponseSchema,
}).strict();

export const monthlyCloseRevisionListResponseSchema = z.array(monthlyCloseRevisionResponseSchema);
export const monthlyCloseRevisionResponseListItemSchema = monthlyCloseRevisionResponseSchema;
export const monthlyCloseReopenResponseSchema = z.object({
  id: identifier,
  revisionId: identifier,
  revision: z.number().int().positive(),
  reason: z.string().min(1),
  actorUserId: identifier,
  reopenedAt: z.string().datetime({ offset: true }),
}).strict();

export type MonthlyClosePeriodInput = z.infer<typeof monthlyClosePeriodInputSchema>;
export type MonthlyCloseReopenInput = z.infer<typeof monthlyCloseReopenInputSchema>;
export type MonthlyCloseRevisionResponse = z.infer<typeof monthlyCloseRevisionResponseSchema>;
export type MonthlyCloseReopenResponse = z.infer<typeof monthlyCloseReopenResponseSchema>;

export const monthlyCloseDecisionResponseSchema = z.object({
  transactionId: identifier,
  status: z.enum(['pending', 'paid', 'cancelled', 'carried_over']),
  carryover: z.object({
    id: identifier,
    childTransactionId: identifier,
    destinationCompetence: monthlyClosePreviewQuerySchema.shape.competence,
    originalStatus: z.enum(['planned', 'pending']),
  }).strict().nullable(),
}).strict();
