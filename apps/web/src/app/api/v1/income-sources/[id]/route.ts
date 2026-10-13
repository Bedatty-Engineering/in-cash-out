import { z } from 'zod';

import { incomeSourceQuerySchema, incomeSourceUpdateSchema } from '@in-cash-out/contracts/income-source';

import { invalidRequest, notFound, readJson, requireHouseholdRole, withApiUser } from '../../../../../server/resources';
import { isValidMonthlyCreditAccount } from '../../../../../server/income-credit-account';

const idSchema = z.string().uuid();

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

export async function PATCH(request: Request, context: { params: Promise<{ id: string }> }): Promise<Response> {
  return withApiUser(request, async (client) => {
    const { id } = await context.params;
    const household = incomeSourceQuerySchema.pick({ householdId: true }).safeParse(Object.fromEntries(new URL(request.url).searchParams));
    const input = incomeSourceUpdateSchema.safeParse(await readJson(request));
    if (!idSchema.safeParse(id).success || !household.success || !input.success) return invalidRequest();
    await requireHouseholdRole(client, household.data.householdId, false);
    const existing = await client.query<{
      readonly monthly_deductions_amount_cents: number | string | null;
      readonly monthly_deduction_items: unknown;
      readonly monthly_gross_amount_cents: number | string | null;
      readonly monthly_net_amount_cents: number | string;
      readonly net_calculation_mode: 'manual' | 'gross_minus_deductions';
      readonly source_kind: string;
      readonly account_id: string | null;
    }>(
      `SELECT source_kind, monthly_net_amount_cents, monthly_gross_amount_cents,
              monthly_deductions_amount_cents, monthly_deduction_items, net_calculation_mode, account_id
       FROM household_income_sources WHERE id = $1 AND household_id = $2 AND deleted_at IS NULL`,
      [id, household.data.householdId],
    );
    if (existing.rows[0] === undefined) return notFound();
    const updatesCreditAccount = Object.hasOwn(input.data, 'accountId') && input.data.accountId !== existing.rows[0].account_id;
    if (updatesCreditAccount && input.data.accountId != null
      && input.data.accountId !== existing.rows[0].account_id
      && !await isValidMonthlyCreditAccount(client, household.data.householdId, input.data.accountId)) return invalidRequest();
    const updatesCompanyLink = Object.hasOwn(input.data, 'payingCompanySourceId');
    if (existing.rows[0].source_kind === 'company' && (input.data.thirteenthNetAmountCents !== undefined || updatesCompanyLink)) return invalidRequest();
    const existingSource = existing.rows[0];
    const updatesGrossAmount = Object.hasOwn(input.data, 'monthlyGrossAmountCents');
    const updatesDeductionsAmount = Object.hasOwn(input.data, 'monthlyDeductionsAmountCents');
    const updatesDeductionItems = Object.hasOwn(input.data, 'monthlyDeductionItems');
    const requestedDeductionItems = updatesDeductionItems
      ? input.data.monthlyDeductionItems ?? []
      : updatesDeductionsAmount ? [] : Array.isArray(existingSource.monthly_deduction_items) ? existingSource.monthly_deduction_items as { title: string; amountCents: number }[] : [];
    const itemDeductionsAmountCents = requestedDeductionItems.reduce((total, item) => total + item.amountCents, 0);
    const grossAmountCents = updatesGrossAmount
      ? input.data.monthlyGrossAmountCents ?? null
      : existingSource.monthly_gross_amount_cents === null ? null : Number(existingSource.monthly_gross_amount_cents);
    const deductionsAmountCents = updatesDeductionItems
      ? itemDeductionsAmountCents
      : updatesDeductionsAmount
      ? input.data.monthlyDeductionsAmountCents ?? null
      : existingSource.monthly_deductions_amount_cents === null ? null : Number(existingSource.monthly_deductions_amount_cents);
    const netCalculationMode = input.data.netCalculationMode ?? existingSource.net_calculation_mode;
    let monthlyNetAmountCents = input.data.monthlyNetAmountCents ?? Number(existingSource.monthly_net_amount_cents);
    if (netCalculationMode === 'gross_minus_deductions') {
      if (grossAmountCents === null || grossAmountCents - (deductionsAmountCents ?? 0) < 0) return invalidRequest();
      const calculatedNetAmountCents = grossAmountCents - (deductionsAmountCents ?? 0);
      if (input.data.monthlyNetAmountCents !== undefined && input.data.monthlyNetAmountCents !== calculatedNetAmountCents) return invalidRequest();
      monthlyNetAmountCents = calculatedNetAmountCents;
    }
    if (existing.rows[0].source_kind === 'participant' && input.data.payingCompanySourceId != null) {
      const company = await client.query(
        `SELECT id FROM household_income_sources
         WHERE household_id = $1 AND id = $2 AND source_kind = 'company' AND deleted_at IS NULL`,
        [household.data.householdId, input.data.payingCompanySourceId],
      );
      if (company.rows[0] === undefined) return invalidRequest();
    }
    const result = await client.query<Record<string, unknown>>(
      `UPDATE household_income_sources SET
         name = COALESCE($1, name),
         monthly_net_amount_cents = $2,
         thirteenth_net_amount_cents = COALESCE($3, thirteenth_net_amount_cents),
         paying_company_source_id = CASE WHEN $4::boolean THEN $5::uuid ELSE paying_company_source_id END,
         monthly_gross_amount_cents = CASE WHEN $6::boolean THEN $7::bigint ELSE monthly_gross_amount_cents END,
         monthly_deductions_amount_cents = CASE WHEN $8::boolean THEN $9::bigint ELSE monthly_deductions_amount_cents END,
         monthly_deduction_items = CASE WHEN $10::boolean THEN $11::jsonb ELSE monthly_deduction_items END,
         net_calculation_mode = $12,
         account_id = CASE WHEN $15::boolean THEN $16::uuid ELSE account_id END,
         automatic_credit_start_date = CASE WHEN $15::boolean THEN
           CASE WHEN $16::uuid IS NULL THEN NULL ELSE
             (date_trunc('month', clock_timestamp() AT TIME ZONE 'America/Sao_Paulo') + interval '1 month')::date END
           ELSE automatic_credit_start_date END,
         monthly_credit_day = COALESCE($17, monthly_credit_day),
         updated_at = clock_timestamp()
       WHERE id = $13 AND household_id = $14 AND deleted_at IS NULL
       RETURNING id, source_kind, participant_user_id, name, category, account_id,
                 monthly_net_amount_cents, monthly_gross_amount_cents, monthly_deductions_amount_cents, monthly_deduction_items,
                 net_calculation_mode, thirteenth_net_amount_cents, paying_company_source_id,
                 automatic_credit_start_date::text, monthly_credit_day, created_at, updated_at`,
      [input.data.name ?? null, monthlyNetAmountCents, input.data.thirteenthNetAmountCents ?? null,
        updatesCompanyLink, input.data.payingCompanySourceId ?? null,
        updatesGrossAmount, grossAmountCents, updatesDeductionsAmount || updatesDeductionItems, deductionsAmountCents,
        updatesDeductionItems || updatesDeductionsAmount, JSON.stringify(requestedDeductionItems),
        netCalculationMode, id, household.data.householdId, updatesCreditAccount,
        input.data.accountId ?? null, input.data.monthlyCreditDay ?? null],
    );
    const row = result.rows[0];
    return row === undefined ? notFound() : Response.json(incomeSourceDto(row));
  });
}

export async function DELETE(request: Request, context: { params: Promise<{ id: string }> }): Promise<Response> {
  return withApiUser(request, async (client) => {
    const { id } = await context.params;
    const household = incomeSourceQuerySchema.pick({ householdId: true }).safeParse(Object.fromEntries(new URL(request.url).searchParams));
    if (!idSchema.safeParse(id).success || !household.success) return invalidRequest();
    await requireHouseholdRole(client, household.data.householdId, false);
    const result = await client.query(
      `UPDATE household_income_sources SET deleted_at = clock_timestamp(), updated_at = clock_timestamp()
       WHERE id = $1 AND household_id = $2 AND deleted_at IS NULL`,
      [id, household.data.householdId],
    );
    return result.rowCount === 0 ? notFound() : new Response(null, { status: 204 });
  });
}
