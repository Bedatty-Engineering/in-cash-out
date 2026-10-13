import { z } from 'zod';

import { fundPixPermanentDeleteSchema } from '@in-cash-out/contracts/fund-pix';
import { requireCompetencesOpen } from '../../../../../../server/competence-guard';
import { invalidRequest, notFound, readJson, requireHouseholdRole, withApiUser } from '../../../../../../server/resources';
import { withIdempotency } from '../../../../../../server/idempotency';

const idSchema = z.string().uuid();

export async function POST(request: Request, context: { params: Promise<{ id: string }> }): Promise<Response> {
  return withApiUser(request, async (client, user) => {
    const { id } = await context.params;
    const input = fundPixPermanentDeleteSchema.safeParse(await readJson(request));
    if (!idSchema.safeParse(id).success || !input.success || request.headers.get('idempotency-key') === null) return invalidRequest();
    await requireHouseholdRole(client, input.data.householdId, false);
    return withIdempotency(client, request, {
      actorId: user.userId, householdId: input.data.householdId,
      operation: `permanently_delete_fund_pix_advance:${id}`, payload: input.data,
    }, async () => {
      const locked = await client.query<{ readonly id: string }>(
        'SELECT id FROM fund_pix_advances WHERE household_id = $1 AND id = $2 FOR UPDATE', [input.data.householdId, id],
      );
      if (locked.rows[0] === undefined) return notFound();
      const competences = await client.query<{ readonly competence: string }>(
        `SELECT DISTINCT to_char(posting.competence, 'YYYY-MM') AS competence
         FROM account_postings posting
         LEFT JOIN fund_pix_repayments repayment
           ON posting.source_type = 'fund_pix_repayment'
          AND repayment.household_id = posting.household_id AND repayment.id = posting.source_id
         WHERE posting.household_id = $1
           AND ((posting.source_type = 'fund_pix_advance' AND posting.source_id = $2)
             OR (posting.source_type = 'fund_pix_repayment' AND repayment.advance_id = $2))
         ORDER BY competence`,
        [input.data.householdId, id],
      );
      await requireCompetencesOpen(client, input.data.householdId, competences.rows.map((row) => row.competence));
      await client.query('SELECT public.permanently_delete_fund_pix_advance($1, $2)', [input.data.householdId, id]);
      return Response.json({ id, removed: true });
    });
  });
}
