import { z } from 'zod';

const uuid = z.string().uuid();
export const competenceSchema = z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/);

export const foodBudgetQuerySchema = z.object({
  householdId: uuid,
  competence: competenceSchema,
}).strict();

export const foodBudgetUpsertSchema = foodBudgetQuerySchema.extend({
  limitCents: z.number().int().safe().positive(),
}).strict();

export const foodBudgetSourceCreateSchema = foodBudgetQuerySchema.extend({
  name: z.string().trim().min(1).max(100),
  limitCents: z.number().int().safe().positive(),
  responsibleParty: z.enum(['he', 'she', 'shared']).default('shared'),
}).strict();

export const foodBudgetSourceUpdateSchema = foodBudgetSourceCreateSchema;
export const foodBudgetSourceMonthlyAmountSchema = foodBudgetQuerySchema.extend({
  limitCents: z.number().int().safe().positive(),
}).strict();

export type FoodBudgetUpsert = z.infer<typeof foodBudgetUpsertSchema>;
export type FoodBudgetSourceCreate = z.infer<typeof foodBudgetSourceCreateSchema>;
export type FoodBudgetSourceUpdate = z.infer<typeof foodBudgetSourceUpdateSchema>;
export type FoodBudgetSourceMonthlyAmount = z.infer<typeof foodBudgetSourceMonthlyAmountSchema>;
