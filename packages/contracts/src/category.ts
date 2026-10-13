import { z } from 'zod';

const nonEmptyText = z.string().trim().min(1).max(160);
const uuid = z.string().uuid();

export const categoryCreateSchema = z.object({
  householdId: uuid,
  name: nonEmptyText,
  parentCategoryId: uuid.nullable().optional(),
  type: nonEmptyText,
}).strict();

export const categoryUpdateSchema = z.object({
  name: nonEmptyText.optional(),
  parentCategoryId: uuid.nullable().optional(),
  type: nonEmptyText.optional(),
}).strict().refine((value) => Object.keys(value).length > 0);

export const categoryQuerySchema = z.object({
  householdId: uuid,
  limit: z.coerce.number().int().min(1).max(100).default(50),
  offset: z.coerce.number().int().min(0).max(10_000).default(0),
}).strict();

export type CategoryCreate = z.infer<typeof categoryCreateSchema>;
export type CategoryUpdate = z.infer<typeof categoryUpdateSchema>;
