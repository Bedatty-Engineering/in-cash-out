import { authenticateApiRequest, AuthenticationError } from '../../../../server/auth';
import { queryAsUser } from '../../../../server/database';
import { problemResponse } from '../../../../server/problem';

export async function GET(request: Request): Promise<Response> {
  try {
    const user = await authenticateApiRequest(request);
    const households = await queryAsUser<{ readonly id: string; readonly name: string }>(
      user,
      `SELECT household.id, household.name
       FROM household_members AS membership
       JOIN households AS household ON household.id = membership.household_id
       WHERE membership.user_id = current_setting('request.jwt.claim.sub', true)::uuid
         AND membership.status = 'active' AND household.deleted_at IS NULL
       ORDER BY household.name ASC, household.id ASC`,
    );
    return Response.json({
      households: households.rows,
      user: { email: user.email ?? null, id: user.userId, name: user.name ?? null },
    });
  } catch (error: unknown) {
    if (error instanceof AuthenticationError) {
      return problemResponse({ status: 401, title: 'Authentication required' });
    }
    return problemResponse({ status: 500, title: 'Internal server error' });
  }
}
