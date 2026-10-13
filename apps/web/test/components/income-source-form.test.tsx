import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';

import { IncomeSourceForm, updateDeductionTitle } from '../../src/components/income-source-form.js';
import { IncomeOverview } from '../../src/components/income-overview.js';
import { calculateConfiguredIncomeTotals, calculateNetFromGrossAndDeductions, formatIncomeMoney, parseIncomeCents, parseOptionalIncomeCents, sumDeductionItemsAmountCents, sumMonthlyIncomeCents } from '../../src/components/income-display.js';

describe('income configuration UI', () => {
  it('updates a named deduction title in the selected row', () => {
    expect(updateDeductionTitle([
      { title: '', amountCents: undefined },
      { title: 'Health plan', amountCents: 15_000 },
    ], 0, 'Income tax')).toEqual([
      { title: 'Income tax', amountCents: undefined },
      { title: 'Health plan', amountCents: 15_000 },
    ]);
  });

  it('shows concise income summaries and keeps source forms closed until requested', () => {
    const markup = renderToStaticMarkup(<IncomeOverview
      householdId="10000000-0000-4000-8000-000000000001"
      participantUserId="20000000-0000-4000-8000-000000000001"
      sources={[
        { id: 'pf-1', category: 'PF', monthlyNetAmountCents: 445_000, monthlyGrossAmountCents: 500_000, monthlyDeductionsAmountCents: 55_000, monthlyDeductionItems: [{ title: 'Income tax', amountCents: 55_000 }], netCalculationMode: 'manual', name: 'Alex', participantUserId: '20000000-0000-4000-8000-000000000001', sourceKind: 'participant', thirteenthNetAmountCents: 450_000, payingCompanySourceId: 'pj-1' },
        { id: 'pf-2', category: 'PF', monthlyNetAmountCents: 125_000, name: 'Alex freelance', participantUserId: '20000000-0000-4000-8000-000000000001', sourceKind: 'participant', thirteenthNetAmountCents: 0 },
        { id: 'pj-1', category: 'PJ', monthlyNetAmountCents: 1_900_000, monthlyGrossAmountCents: 2_000_000, monthlyDeductionsAmountCents: 100_000, netCalculationMode: 'gross_minus_deductions', name: 'Bedatty', participantUserId: null, sourceKind: 'company', thirteenthNetAmountCents: null },
      ]}
      onChanged={() => undefined}
    />);
    expect(markup).toContain('Household total');
    expect(markup).toContain('Company income');
    expect(markup).toContain('Alex');
    expect(markup).toContain('Alex freelance');
    expect(markup).toContain('Bedatty');
    expect(markup).toContain('R$ 14,550.00');
    const totalBreakdownStart = markup.indexOf('class="income-total-breakdown"');
    const totalBreakdown = markup.slice(totalBreakdownStart, markup.indexOf('</div>', totalBreakdownStart));
    expect(totalBreakdown).toContain('Company income · PJ');
    expect(totalBreakdown).not.toContain('Gross company income · PJ');
    expect(totalBreakdown).not.toContain('Linked PF salaries');
    expect(markup).toContain('Gross company amount');
    expect(markup).toContain('Remaining after linked PF salaries');
    expect(markup).toContain('Net PJ amount before linked PF salaries');
    expect(markup).toContain('R$ 19,000.00');
    expect(markup).toContain('R$ 20,000.00');
    expect(markup).toContain('R$ 4,450.00');
    expect(markup).toContain('aria-label="About configured income"');
    expect(markup).toContain('role="tooltip"');
    expect(markup).toContain('id="configured-income-help"');
    expect(markup).not.toContain('class="income-total-note"');
    expect(markup).toContain('Paid by');
    expect(markup).toContain('Gross monthly income');
    expect(markup).toContain('Income tax');
    expect(markup).toContain('R$ 5,000.00');
    expect(markup).toContain('R$ 550.00');
    expect(markup).toContain('Add income source');
    expect(markup).toContain('class="income-source-section-heading"');
    expect(markup.indexOf('income-source-section-heading')).toBeLessThan(markup.indexOf('class="income-grid"'));
    expect(markup.indexOf('class="income-add-row"')).toBe(-1);
    expect(markup).not.toContain('Net monthly amount (BRL)');
    expect(markup).toContain('aria-label="Remove Alex"');
    expect(markup).toContain('class="action-menu"');
    expect(markup).toContain('More actions');
  });

  it('parses and sums configured monthly amounts without applying financial formulas', () => {
    expect(parseIncomeCents('0')).toBe(0);
    expect(parseIncomeCents('4500.75')).toBe(450_075);
    expect(parseIncomeCents('-1')).toBeUndefined();
    expect(parseOptionalIncomeCents('')).toBe(0);
    expect(parseOptionalIncomeCents('125.50')).toBe(12_550);
    expect(sumMonthlyIncomeCents([{ monthlyNetAmountCents: 450_075 }, { monthlyNetAmountCents: 800_000 }])).toBe(1_250_075n);
    expect(sumMonthlyIncomeCents([{ monthlyNetAmountCents: Number.MAX_SAFE_INTEGER }, { monthlyNetAmountCents: Number.MAX_SAFE_INTEGER }])).toBe(BigInt(Number.MAX_SAFE_INTEGER) * 2n);
    expect(formatIncomeMoney(1_250_075n)).toBe('R$\u00a012,500.75');
    expect(formatIncomeMoney(1_250_075n, 'pt-BR')).toBe('R$\u00a012.500,75');
  });

  it('renders participant salary and independently entered 13th salary fields', () => {
    const source = { id: 'pf-1', category: 'PF' as const, monthlyNetAmountCents: 445_000, name: 'Alex', participantUserId: '20000000-0000-4000-8000-000000000001', sourceKind: 'participant' as const, thirteenthNetAmountCents: 0, payingCompanySourceId: 'pj-1' };
    const company = { id: 'pj-1', category: 'PJ' as const, monthlyNetAmountCents: 1_900_000, name: 'Bedatty', participantUserId: null, sourceKind: 'company' as const, thirteenthNetAmountCents: null };
    const markup = renderToStaticMarkup(<IncomeSourceForm
      householdId="10000000-0000-4000-8000-000000000001"
      participantUserId="20000000-0000-4000-8000-000000000001"
      companies={[company]}
      sourceKind="participant"
      source={source}
      onSaved={() => undefined}
    />);
    expect(markup).toContain('Participant name');
    expect(markup).toContain('Net monthly amount (BRL)');
    expect(markup).toContain('Net 13th salary (BRL)');
    const thirteenthField = markup.slice(markup.indexOf('Net 13th salary (BRL)'), markup.indexOf('</label>', markup.indexOf('Net 13th salary (BRL)')));
    expect(thirteenthField).not.toContain('required=""');
    expect(markup).toContain('PF');
    expect(markup).toContain('Link this PF source to a PJ company');
    expect(markup).toContain('Bedatty');
    expect(markup).not.toContain('Gross monthly income (BRL, optional)');
    expect(markup).not.toContain('Monthly payroll deductions (taxes, etc.; optional, BRL)');
    expect(markup).toContain('Calculate net amount automatically');
    expect(markup).toContain('type="checkbox" name="calculateNetAutomatically"/>');
  });

  it('offers verified household accounts as the destination for monthly credits', () => {
    const source = { id: 'pf-1', category: 'PF' as const, monthlyNetAmountCents: 445_000, name: 'Alex', participantUserId: '20000000-0000-4000-8000-000000000001', sourceKind: 'participant' as const, thirteenthNetAmountCents: 0 };
    const markup = renderToStaticMarkup(<IncomeSourceForm
      householdId="10000000-0000-4000-8000-000000000001"
      participantUserId="20000000-0000-4000-8000-000000000001"
      companies={[]}
      accounts={[{ id: 'account-amanda', name: 'Itau Amanda', active: true, balanceClass: 'asset' as const, opening: { asOfDate: '2026-10-01' } }]}
      sourceKind="participant"
      source={source}
      onSaved={() => undefined}
    />);
    expect(markup).toContain('Monthly credit account');
    expect(markup).toContain('Itau Amanda');
    expect(markup).toContain('Monthly credit day');
    expect(markup).toContain('name="monthlyCreditDay"');
    expect(markup).toContain('value="1" selected=""');
  });

  it('checks automatic net calculation when editing a source configured that way', () => {
    const source = {
      id: 'pf-auto', category: 'PF' as const, monthlyNetAmountCents: 445_000, monthlyGrossAmountCents: 500_000,
      monthlyDeductionsAmountCents: 55_000, monthlyDeductionItems: [{ title: 'Income tax', amountCents: 45_000 }, { title: 'Health plan', amountCents: 10_000 }], netCalculationMode: 'gross_minus_deductions' as const,
      name: 'Alex', participantUserId: '20000000-0000-4000-8000-000000000001', sourceKind: 'participant' as const,
      thirteenthNetAmountCents: 0,
    };
    const markup = renderToStaticMarkup(<IncomeSourceForm
      householdId="10000000-0000-4000-8000-000000000001"
      participantUserId="20000000-0000-4000-8000-000000000001"
      companies={[]}
      sourceKind="participant"
      source={source}
      onSaved={() => undefined}
    />);
    expect(markup).toContain('name="calculateNetAutomatically" checked=""');
    expect(markup).toContain('R$ 4,450.00');
    expect(markup).toContain('Gross monthly income (BRL, optional)');
    expect(markup).toContain('Monthly payroll deductions (taxes, etc.; optional, BRL)');
    expect(markup).toContain('Income tax');
    expect(markup).toContain('Health plan');
    expect(markup).toContain('Add deduction');
    expect(markup).toContain('value="Income tax"');
    expect(markup).toContain('name="deductionAmount-0"');
  });

  it('keeps PF gross and deductions hidden until automatic net calculation is enabled', () => {
    const source = { id: 'pf-manual', category: 'PF' as const, monthlyNetAmountCents: 445_000, name: 'Alex', participantUserId: '20000000-0000-4000-8000-000000000001', sourceKind: 'participant' as const, thirteenthNetAmountCents: 0 };
    const markup = renderToStaticMarkup(<IncomeSourceForm
      householdId="10000000-0000-4000-8000-000000000001"
      participantUserId="20000000-0000-4000-8000-000000000001"
      companies={[]}
      sourceKind="participant"
      source={source}
      onSaved={() => undefined}
    />);
    expect(markup).not.toContain('Gross monthly income (BRL, optional)');
    expect(markup).not.toContain('Monthly payroll deductions (taxes, etc.; optional, BRL)');
    expect(markup).toContain('Net monthly amount (BRL)');
  });

  it('subtracts linked PF salaries from PJ remainders and counts the linked amount once', () => {
    const sources = [
      { id: 'pf-1', category: 'PF' as const, monthlyNetAmountCents: 445_000, name: 'Alex', participantUserId: '20000000-0000-4000-8000-000000000001', sourceKind: 'participant' as const, thirteenthNetAmountCents: 0, payingCompanySourceId: 'pj-1' },
      { id: 'pj-1', category: 'PJ' as const, monthlyNetAmountCents: 1_900_000, name: 'Bedatty', participantUserId: null, sourceKind: 'company' as const, thirteenthNetAmountCents: null, payingCompanySourceId: null },
    ];
    const totals = calculateConfiguredIncomeTotals(sources);
    expect(totals.companyRemainderById.get('pj-1')).toBe(1_455_000n);
    expect(totals.householdTotalCents).toBe(1_900_000n);
    expect(totals.companyTotalCents).toBe(1_455_000n);
    expect(totals.companyGrossTotalCents).toBe(1_900_000n);
    expect(totals.allocatedParticipantTotalCents).toBe(445_000n);
  });

  it('formats negative company remainders with an explicit minus sign', () => {
    expect(formatIncomeMoney(-50n, 'pt-BR')).toBe('-R$\u00a00,50');
  });

  it('calculates net income only from a present gross amount and nonnegative remainder', () => {
    expect(calculateNetFromGrossAndDeductions(500_000, 55_000)).toBe(445_000);
    expect(calculateNetFromGrossAndDeductions(500_000, undefined)).toBe(500_000);
    expect(calculateNetFromGrossAndDeductions(undefined, 55_000)).toBeUndefined();
    expect(calculateNetFromGrossAndDeductions(50_000, 55_000)).toBeUndefined();
    expect(sumDeductionItemsAmountCents([{ amountCents: 45_000 }, { amountCents: 15_000 }])).toBe(60_000);
    expect(sumDeductionItemsAmountCents([{ amountCents: -1 }])).toBeUndefined();
    expect(sumDeductionItemsAmountCents([{ amountCents: Number.MAX_SAFE_INTEGER }, { amountCents: 1 }])).toBeUndefined();
  });
});
