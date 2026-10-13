import { z } from 'zod';

import { categoryQuerySchema, categoryUpdateSchema } from '@in-cash-out/contracts/category';

import { invalidRequest, notFound, readJson, requireHouseholdRole, withApiUser } from '../../../../../server/resources';

const idSchema = z.string().uuid();

function categoryDto(row: Record<string, unknown>) {
  return {
    createdAt: row['created_at'],
    id: row['id'],
    name: row['name'],
    parentCategoryId: row['parent_category_id'],
    type: row['type'],
    updatedAt: row['updated_at'],
  };
}

export async function PATCH(request: Request, context: { params: Promise<{ id: string }> }): Promise<Response> {
  return withApiUser(request, async (client) => {
    const { id } = await context.params;
    const household = categoryQuerySchema.pick({ householdId: true }).safeParse(Object.fromEntries(new URL(request.url).searchParams));
    const input = categoryUpdateSchema.safeParse(await readJson(request));
    if (!idSchema.safeParse(id).success || !household.success || !input.success) return invalidRequest();
    await requireHouseholdRole(client, household.data.householdId, true);
    const changes = input.data;
    const result = await client.query<Record<string, unknown>>(
      `UPDATE categories SET
        name = COALESCE($1, name),
        type = COALESCE($2, type),
        parent_category_id = CASE WHEN $3 THEN $4::uuid ELSE parent_category_id END,
        updated_at = clock_timestamp()
       WHERE id = $5 AND household_id = $6 AND deleted_at IS NULL
       RETURNING id, name, type, parent_category_id, created_at, updated_at`,
      [changes.name ?? null, changes.type ?? null, changes.parentCategoryId !== undefined, changes.parentCategoryId ?? null, id, household.data.householdId],
    );
    const row = result.rows[0];
    return row === undefined ? notFound() : Response.json(categoryDto(row));
  });
}

export async function DELETE(request: Request, context: { params: Promise<{ id: string }> }): Promise<Response> {
  return withApiUser(request, async (client) => {
    const { id } = await context.params;
    const household = categoryQuerySchema.pick({ householdId: true }).safeParse(Object.fromEntries(new URL(request.url).searchParams));
    if (!idSchema.safeParse(id).success || !household.success) return invalidRequest();
    await requireHouseholdRole(client, household.data.householdId, true);
    const result = await client.query(
      `UPDATE categories SET deleted_at = clock_timestamp(), updated_at = clock_timestamp()
       WHERE id = $1 AND household_id = $2 AND deleted_at IS NULL`,
      [id, household.data.householdId],
    );
    return result.rowCount === 0 ? notFound() : new Response(null, { status: 204 });
  });
}
