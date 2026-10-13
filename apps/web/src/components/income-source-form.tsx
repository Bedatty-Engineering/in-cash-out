'use client';

import { useState, type FormEvent } from 'react';

import { calculateNetFromGrossAndDeductions, formatIncomeMoney, parseIncomeCents, parseOptionalIncomeCents, sumDeductionItemsAmountCents } from './income-display';
import { useLanguage } from './language-provider';
import { LoadingIndicator } from './loading-indicator';
import { MoneyInput } from './money-input';

export interface IncomeSource {
  readonly accountId?: string | null;
  readonly automaticCreditStartDate?: string | null;
  readonly monthlyCreditDay?: number;
  readonly category: 'PF' | 'PJ';
  readonly id: string;
  readonly monthlyNetAmountCents: number;
  readonly monthlyGrossAmountCents?: number | null;
  readonly monthlyDeductionsAmountCents?: number | null;
  readonly monthlyDeductionItems?: readonly { readonly title: string; readonly amountCents: number }[];
  readonly netCalculationMode?: 'manual' | 'gross_minus_deductions';
  readonly name: string;
  readonly payingCompanySourceId?: string | null;
  readonly participantUserId: string | null;
  readonly sourceKind: 'participant' | 'company';
  readonly thirteenthNetAmountCents: number | null;
}

export interface IncomeCreditAccount {
  readonly active: boolean;
  readonly balanceClass: 'asset' | 'credit_card_liability' | null;
  readonly id: string;
  readonly name: string;
  readonly opening: { readonly asOfDate: string } | null;
}

interface IncomeSourceFormProps {
  readonly accounts?: readonly IncomeCreditAccount[];
  readonly companies: readonly IncomeSource[];
  readonly householdId: string;
  readonly participantUserId?: string;
  readonly sourceKind: 'participant' | 'company';
  readonly source?: IncomeSource;
  readonly onSaved: () => void;
}

interface IncomeDeductionDraft {
  readonly title: string;
  readonly amountCents: number | undefined;
}

export function updateDeductionTitle(items: readonly IncomeDeductionDraft[], index: number, title: string): IncomeDeductionDraft[] {
  return items.map((deduction, itemIndex) => itemIndex === index ? { ...deduction, title } : deduction);
}

export function IncomeSourceForm({ accounts = [], companies, householdId, participantUserId, sourceKind, source, onSaved }: IncomeSourceFormProps) {
  const { language, t } = useLanguage();
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [linkToCompany, setLinkToCompany] = useState(source?.payingCompanySourceId != null);
  const [calculateNetAutomatically, setCalculateNetAutomatically] = useState(source?.netCalculationMode === 'gross_minus_deductions');
  const [grossAmountCents, setGrossAmountCents] = useState<number | undefined>(source?.monthlyGrossAmountCents ?? undefined);
  const [deductionItems, setDeductionItems] = useState<IncomeDeductionDraft[]>(() => source?.monthlyDeductionItems?.map((item) => ({ title: item.title, amountCents: item.amountCents })) ?? (source?.monthlyDeductionsAmountCents == null || source.monthlyDeductionsAmountCents === 0 ? [] : [{ title: 'Existing deductions', amountCents: source.monthlyDeductionsAmountCents }]));
  const deductionsAmountCents = sumDeductionItemsAmountCents(deductionItems.filter((item): item is { title: string; amountCents: number } => item.amountCents !== undefined));
  const calculatedNetAmountCents = calculateNetFromGrossAndDeductions(grossAmountCents, deductionsAmountCents);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    const form = new FormData(event.currentTarget);
    const grossRaw = String(form.get('grossAmount') ?? '').trim();
    const monthlyGrossAmountCents = calculateNetAutomatically
      ? grossRaw === '' ? null : parseIncomeCents(grossRaw)
      : grossAmountCents ?? null;
    const monthlyDeductionItems = deductionItems.filter((item): item is IncomeDeductionDraft & { readonly amountCents: number } => item.title.trim() !== '' && item.amountCents !== undefined).map((item) => ({ title: item.title.trim(), amountCents: item.amountCents }));
    const monthlyDeductionsAmountCents = sumDeductionItemsAmountCents(monthlyDeductionItems);
    if (monthlyDeductionsAmountCents === undefined || (calculateNetAutomatically && monthlyDeductionItems.length !== deductionItems.length)) {
      setError(t('Give every deduction a title and a valid amount.'));
      return;
    }
    const monthlyNetAmountCents = calculateNetAutomatically
      ? calculateNetFromGrossAndDeductions(monthlyGrossAmountCents ?? undefined, monthlyDeductionsAmountCents ?? undefined)
      : parseIncomeCents(String(form.get('monthlyAmount') ?? ''));
    const thirteenthNetAmountCents = sourceKind === 'participant'
      ? parseOptionalIncomeCents(String(form.get('thirteenthAmount') ?? ''))
      : undefined;
    if (calculateNetAutomatically && grossRaw !== '' && monthlyGrossAmountCents === undefined) {
      setError(t('Enter valid amounts with no more than two decimal places.'));
      return;
    }
    if (monthlyNetAmountCents === undefined) {
      setError(t(calculateNetAutomatically ? 'Enter gross income and ensure it covers deductions.' : 'Enter valid amounts with no more than two decimal places.'));
      return;
    }
    if (sourceKind === 'participant' && thirteenthNetAmountCents === undefined) {
      setError(t('Enter valid amounts with no more than two decimal places.'));
      return;
    }
    if (sourceKind === 'participant' && participantUserId === undefined) {
      setError(t('Your participant identity could not be verified. Reload and try again.'));
      return;
    }
    const name = String(form.get('name') ?? '').trim();
    const accountId = String(form.get('accountId') ?? '') || null;
    const monthlyCreditDay = Number(form.get('monthlyCreditDay') ?? 1);
    const payingCompanySourceId = sourceKind === 'participant'
      ? form.get('linkToCompany') === 'on' ? String(form.get('payingCompanySourceId') ?? '') || null : null
      : undefined;
    if (sourceKind === 'participant' && form.get('linkToCompany') === 'on' && payingCompanySourceId === null) {
      setError(t('Choose the PJ company that pays this PF source.'));
      return;
    }
    setBusy(true);
    try {
      const response = await fetch(source === undefined ? '/api/v1/income-sources' : `/api/v1/income-sources/${source.id}?householdId=${encodeURIComponent(householdId)}`, {
        method: source === undefined ? 'POST' : 'PATCH',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(source === undefined
          ? {
              householdId,
              name,
              sourceKind,
              category: sourceKind === 'participant' ? 'PF' : 'PJ',
              monthlyNetAmountCents,
              monthlyGrossAmountCents,
              monthlyDeductionsAmountCents,
              monthlyDeductionItems,
              accountId,
              monthlyCreditDay,
              netCalculationMode: calculateNetAutomatically ? 'gross_minus_deductions' : 'manual',
              ...(sourceKind === 'participant' ? { participantUserId, thirteenthNetAmountCents, payingCompanySourceId } : {}),
            }
          : { name, monthlyNetAmountCents, monthlyGrossAmountCents, monthlyDeductionsAmountCents, monthlyDeductionItems, accountId, monthlyCreditDay, netCalculationMode: calculateNetAutomatically ? 'gross_minus_deductions' : 'manual', ...(sourceKind === 'participant' ? { thirteenthNetAmountCents, payingCompanySourceId } : {}) }),
      });
      if (!response.ok) {
        setError(response.status === 400 ? t('Check the income details and try again.') : t('The income source could not be saved.'));
        return;
      }
      onSaved();
    } catch {
      setError(t('The income source could not be saved. Check your connection and try again.'));
    } finally {
      setBusy(false);
    }
  }

  const heading = sourceKind === 'participant' ? t('Participant name') : t('Company name');
  return (
    <form className="resource-form" onSubmit={submit}>
      <p className="income-category">{sourceKind === 'participant' ? 'PF' : 'PJ'} · {sourceKind === 'participant' ? t('Participant') : t('Company')}</p>
      <label>{heading}<input autoComplete="off" defaultValue={source?.name ?? ''} maxLength={160} name="name" required /></label>
      <label className="income-company-link-toggle"><input checked={calculateNetAutomatically} name="calculateNetAutomatically" onChange={(event) => setCalculateNetAutomatically(event.currentTarget.checked)} type="checkbox" />{t('Calculate net amount automatically (gross minus deductions)')}</label>
      {calculateNetAutomatically ? <>
        <label>{t('Gross monthly income (BRL, optional)')}<MoneyInput {...(source?.monthlyGrossAmountCents == null ? {} : { defaultAmountCents: source.monthlyGrossAmountCents })} name="grossAmount" onAmountCentsChange={(amountCents) => setGrossAmountCents(amountCents)} /></label>
        <fieldset className="income-deduction-list">
          <legend>{t('Monthly payroll deductions (taxes, etc.; optional, BRL)')}</legend>
          {deductionItems.map((item, index) => <div className="income-deduction-row" key={index}>
            <label>{t('Deduction name')}<input autoComplete="off" maxLength={100} onChange={(event) => {
              const title = event.currentTarget.value;
              setDeductionItems((current) => updateDeductionTitle(current, index, title));
            }} required value={item.title} /></label>
            <label>{t('Amount (BRL)')}<MoneyInput name={`deductionAmount-${index}`} onAmountCentsChange={(amountCents) => setDeductionItems((current) => current.map((deduction, itemIndex) => itemIndex === index ? { ...deduction, amountCents } : deduction))} required valueCents={item.amountCents ?? null} /></label>
            <button aria-label={`${t('Remove')} ${item.title || t('deduction')}`} className="text-button text-button-muted" onClick={() => setDeductionItems((current) => current.filter((_, itemIndex) => itemIndex !== index))} type="button">{t('Remove')}</button>
          </div>)}
          <button className="button button-secondary" disabled={deductionItems.length >= 20} onClick={() => setDeductionItems((current) => current.length >= 20 ? current : [...current, { title: '', amountCents: undefined }])} type="button">+ {t('Add deduction')}</button>
        </fieldset>
      </> : null}
      <label>{t(sourceKind === 'participant' ? 'Net monthly amount (BRL)' : 'Net monthly PJ amount (BRL)')}{calculateNetAutomatically ? <output className="income-calculated-value">{calculatedNetAmountCents === undefined ? t('Enter gross income and ensure it covers deductions.') : formatIncomeMoney(calculatedNetAmountCents, language)}</output> : <MoneyInput {...(source === undefined ? {} : { defaultAmountCents: source.monthlyNetAmountCents })} name="monthlyAmount" required />}</label>
      {sourceKind === 'participant' ? <>
        <label>{t('Net 13th salary (BRL)')}<MoneyInput {...(source?.thirteenthNetAmountCents == null ? {} : { defaultAmountCents: source.thirteenthNetAmountCents })} emptyAsZero name="thirteenthAmount" /></label>
        <label className="income-company-link-toggle"><input checked={linkToCompany} name="linkToCompany" onChange={(event) => setLinkToCompany(event.currentTarget.checked)} type="checkbox" />{t('Link this PF source to a PJ company')}</label>
        {linkToCompany ? <label>{t('Salary paid by')}<select defaultValue={source?.payingCompanySourceId ?? ''} name="payingCompanySourceId" required><option disabled value="">{t('Choose a company')}</option>{companies.map((company) => <option key={company.id} value={company.id}>{company.name}</option>)}</select>{companies.length === 0 ? <small>{t('Add a PJ company before linking this PF source.')}</small> : null}</label> : null}
      </> : null}
      <label>{t('Monthly credit account')}<select defaultValue={source?.accountId ?? ''} name="accountId"><option value="">{t('Do not credit automatically')}</option>{accounts.filter((account) => account.balanceClass === 'asset' && account.opening !== null).map((account) => <option disabled={!account.active} key={account.id} value={account.id}>{account.name}{account.active ? '' : ` · ${t('Inactive')}`}</option>)}</select><small>{t('Monthly credits are posted on the chosen day. If that day does not exist in a month, the last day is used. Linked PF salaries are transferred from the PJ account.')}</small></label>
      <label>{t('Monthly credit day')}<select defaultValue={String(source?.monthlyCreditDay ?? 1)} name="monthlyCreditDay">{Array.from({ length: 31 }, (_, index) => index + 1).map((day) => <option key={day} value={day}>{day}</option>)}</select></label>
      {error === null ? null : <p className="form-error" role="alert">{error}</p>}
      <button aria-busy={busy} className="button button-primary" disabled={busy} type="submit">{busy ? <LoadingIndicator label={t('Saving…')} size="inline" /> : source === undefined ? t('Add income source') : t('Save income details')}</button>
      {source === undefined ? null : <p className="muted-copy">{t(sourceKind === 'company' ? 'Current PJ source amount:' : 'Current monthly amount:')} {formatIncomeMoney(source.monthlyNetAmountCents, language)}</p>}
    </form>
  );
}
