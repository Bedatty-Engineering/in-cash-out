import { incomeSourceCreateSchema, incomeSourceQuerySchema } from '@in-cash-out/contracts/income-source';

import { invalidRequest, readJson, requireHouseholdRole, withApiUser } from '../../../../server/resources';
import { isValidMonthlyCreditAccount } from '../../../../server/income-credit-account';

function incomeSourceDto(row: Record<string, unknown>) {
  const monthlyDeductionsAmountCents = row['monthly_deductions_amount_cents'] === null ? null : Number(row['monthly_deductions_amount_cents']);
  const deductionItems = Array.isArray(row['monthly_deduction_items']) ? row['monthly_deduction_items'] : [];
  return {
    category: row['category'],
    accountId: row['account_id'] ?? null,
    automaticCreditStartDate: row['automatic_credit_start_date'] ?? null,
    monthlyCreditDay: Number(row['monthly_credit_day'] ?? 1),
    createdAt: row['created_at'],
    id: row['id'],
    monthlyGrossAmountCents: row['monthly_gross_amount_cents'] === null ? null : Number(row['monthly_gross_amount_cents']),
    monthlyDeductionsAmountCents,
    monthlyDeductionItems: deductionItems.length > 0 ? deductionItems : monthlyDeductionsAmountCents == null || monthlyDeductionsAmountCents === 0 ? [] : [{ title: 'Existing deductions', amountCents: monthlyDeductionsAmountCents }],
    monthlyNetAmountCents: Number(row['monthly_net_amount_cents']),
    name: row['name'],
    netCalculationMode: row['net_calculation_mode'],
    payingCompanySourceId: row['paying_company_source_id'] ?? null,
    participantUserId: row['participant_user_id'],
    sourceKind: row['source_kind'],
    thirteenthNetAmountCents: row['thirteenth_net_amount_cents'] === null ? null : Number(row['thirteenth_net_amount_cents']),
    updatedAt: row['updated_at'],
  };
}

export async function GET(request: Request): Promise<Response> {
  return withApiUser(request, async (client) => {
    const input = incomeSourceQuerySchema.safeParse(Object.fromEntries(new URL(request.url).searchParams));
    if (!input.success) return invalidRequest();
    await requireHouseholdRole(client, input.data.householdId, false);
    const result = await client.query<Record<string, unknown>>(
      `SELECT id, source_kind, participant_user_id, name, category, account_id,
              monthly_net_amount_cents, monthly_gross_amount_cents, monthly_deductions_amount_cents,
              monthly_deduction_items, monthly_credit_day,
              net_calculation_mode, thirteenth_net_amount_cents, paying_company_source_id,
              automatic_credit_start_date::text, created_at, updated_at
       FROM household_income_sources
       WHERE household_id = $1 AND deleted_at IS NULL
       ORDER BY CASE source_kind WHEN 'participant' THEN 0 ELSE 1 END, name ASC, id ASC
       LIMIT $2 OFFSET $3`,
      [input.data.householdId, input.data.limit, input.data.offset],
    );
    return Response.json(result.rows.map(incomeSourceDto));
  });
}

export async function POST(request: Request): Promise<Response> {
  return withApiUser(request, async (client, user) => {
    const input = incomeSourceCreateSchema.safeParse(await readJson(request));
    if (!input.success) return invalidRequest();
    await requireHouseholdRole(client, input.data.householdId, false);
    if (input.data.sourceKind === 'participant' && input.data.participantUserId !== user.userId) return invalidRequest();
    if (input.data.sourceKind === 'participant' && input.data.payingCompanySourceId != null) {
      const company = await client.query(
        `SELECT id FROM household_income_sources
         WHERE household_id = $1 AND id = $2 AND source_kind = 'company' AND deleted_at IS NULL`,
        [input.data.householdId, input.data.payingCompanySourceId],
      );
      if (company.rows[0] === undefined) return invalidRequest();
    }
    if (input.data.accountId != null && !await isValidMonthlyCreditAccount(client, input.data.householdId, input.data.accountId)) return invalidRequest();
    const monthlyDeductionItems = input.data.monthlyDeductionItems ?? [];
    const monthlyDeductionsAmountCents = input.data.monthlyDeductionsAmountCents ?? monthlyDeductionItems.reduce((total, item) => total + item.amountCents, 0);
    const result = await client.query<Record<string, unknown>>(
      `INSERT INTO household_income_sources (
         household_id, source_kind, participant_user_id, name, category,
         monthly_net_amount_cents, monthly_gross_amount_cents, monthly_deductions_amount_cents, monthly_deduction_items,
         net_calculation_mode, thirteenth_net_amount_cents, paying_company_source_id
         , account_id, automatic_credit_start_date, monthly_credit_day
       ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13,
         CASE WHEN $13::uuid IS NULL THEN NULL ELSE (date_trunc('month', clock_timestamp() AT TIME ZONE 'America/Sao_Paulo') + interval '1 month')::date END,
         $14)
       RETURNING id, source_kind, participant_user_id, name, category, account_id,
                 monthly_net_amount_cents, monthly_gross_amount_cents, monthly_deductions_amount_cents, monthly_deduction_items,
                 net_calculation_mode, thirteenth_net_amount_cents, paying_company_source_id,
                 automatic_credit_start_date::text, monthly_credit_day, created_at, updated_at`,
      [
        input.data.householdId,
        input.data.sourceKind,
        input.data.sourceKind === 'participant' ? input.data.participantUserId : null,
        input.data.name,
        input.data.category,
        input.data.monthlyNetAmountCents,
        input.data.monthlyGrossAmountCents ?? null,
        monthlyDeductionsAmountCents,
        JSON.stringify(monthlyDeductionItems),
        input.data.netCalculationMode ?? 'manual',
        input.data.sourceKind === 'participant' ? input.data.thirteenthNetAmountCents : null,
        input.data.sourceKind === 'participant' ? input.data.payingCompanySourceId ?? null : null,
        input.data.accountId ?? null,
        input.data.monthlyCreditDay ?? 1,
      ],
    );
    return Response.json(incomeSourceDto(result.rows[0] ?? {}), { status: 201 });
  });
}
