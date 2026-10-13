import { categoryCreateSchema, categoryQuerySchema } from '@in-cash-out/contracts/category';

import { invalidRequest, readJson, requireHouseholdRole, withApiUser } from '../../../../server/resources';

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

export async function GET(request: Request): Promise<Response> {
  return withApiUser(request, async (client) => {
    const input = categoryQuerySchema.safeParse(Object.fromEntries(new URL(request.url).searchParams));
    if (!input.success) return invalidRequest();
    await requireHouseholdRole(client, input.data.householdId, false);
    const result = await client.query<Record<string, unknown>>(
      `SELECT id, name, type, parent_category_id, created_at, updated_at
       FROM categories WHERE household_id = $1 AND deleted_at IS NULL
       ORDER BY name ASC, id ASC LIMIT $2 OFFSET $3`,
      [input.data.householdId, input.data.limit, input.data.offset],
    );
    return Response.json(result.rows.map(categoryDto));
  });
}

export async function POST(request: Request): Promise<Response> {
  return withApiUser(request, async (client) => {
    const input = categoryCreateSchema.safeParse(await readJson(request));
    if (!input.success) return invalidRequest();
    await requireHouseholdRole(client, input.data.householdId, true);
    const result = await client.query<Record<string, unknown>>(
      `INSERT INTO categories (household_id, name, type, parent_category_id)
       VALUES ($1, $2, $3, $4)
       RETURNING id, name, type, parent_category_id, created_at, updated_at`,
      [input.data.householdId, input.data.name, input.data.type, input.data.parentCategoryId ?? null],
    );
    return Response.json(categoryDto(result.rows[0] ?? {}), { status: 201 });
  });
}
