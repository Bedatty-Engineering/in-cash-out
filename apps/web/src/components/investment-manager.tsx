'use client';

import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import { createIdempotencyKey } from '../lib/idempotency-key';
import { useLanguage } from './language-provider';
import { LoadingIndicator } from './loading-indicator';
import { MoneyInput } from './money-input';
import { AppDialog } from './app-dialog';
import { ActionMenu } from './action-menu';
import { RefreshButton, useRegisterRefreshHandler } from './app-shell';

type Kind = 'contribution' | 'withdrawal' | 'valuation_adjustment';
type Cursor = { readonly createdAt: string; readonly id: string } | null;
interface Opening { readonly asOfDate: string; readonly balanceCents: number }
interface Movement { readonly id: string; readonly kind: Kind; readonly amountCents: number; readonly movementDate: string; readonly reason: string; readonly investmentName: string | null; readonly institutionName: string | null; readonly accountName: string | null; readonly accountImpactCents: number; readonly status: 'planned' | 'completed' | 'reversed'; readonly reversalReason: string | null }
interface Ledger { readonly opening: Opening | null; readonly balanceCents: number | null; readonly items: readonly Movement[]; readonly nextCursor: Cursor }
interface Account { readonly id: string; readonly name: string; readonly active: boolean }
interface Audit { readonly id: string; readonly action: string; readonly actor_user_id: string; readonly created_at: string; readonly previous_state: unknown; readonly subsequent_state: unknown }
interface AuditPage { readonly items: readonly Audit[]; readonly nextCursor: Cursor }
interface MovementInput { readonly householdId: string; readonly kind: Kind; readonly movementDate: string; readonly amount: string; readonly reason?: string; readonly investmentName: string; readonly institutionName: string; readonly accountId: string; readonly status?: 'planned' | 'completed' }
type InputError = { readonly field: 'amount' | 'investmentName' | 'institutionName' | 'accountId' };
type InvestmentLanguage = 'en' | 'pt-BR';

function todayInBrazil(): string { return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo' }).format(new Date()); }
export function nextInvestmentDay(day: string): string {
  const date = new Date(`${day}T00:00:00.000Z`);
  date.setUTCDate(date.getUTCDate() + 1);
  return date.toISOString().slice(0, 10);
}
export function investmentAuditAction(action: string): string {
  return action === 'INSERT' ? 'Created' : action === 'UPDATE' ? 'Updated' : 'Audit event';
}
export function parseInvestmentCents(value: string, signed: boolean, language: InvestmentLanguage = 'en'): number | undefined {
  const text = value.trim();
  const canonicalHiddenValue = language === 'pt-BR' && /^-?\d+\.\d{2}$/.test(text);
  const separator = language === 'pt-BR' && !canonicalHiddenValue ? ',' : '.';
  const escapedSeparator = separator === '.' ? '\\.' : ',';
  if (!new RegExp(`^-?\\d+(?:${escapedSeparator}\\d{1,2})?$`).test(text) || (!signed && text.startsWith('-'))) return undefined;
  const negative = text.startsWith('-');
  const [whole, fraction = ''] = (negative ? text.slice(1) : text).split(separator);
  const cents = Number(whole) * 100 + Number(fraction.padEnd(2, '0'));
  return Number.isSafeInteger(cents) && cents !== 0 ? (negative ? -cents : cents) : undefined;
}
export function parseOpeningCents(value: string, language: InvestmentLanguage = 'en'): number | undefined {
  const text = value.trim();
  if (/^0(?:[.,]0{1,2})?$/.test(text)) return 0;
  return parseInvestmentCents(text, false, language);
}
export function investmentLedgerRefreshStatus(hasLoadedLedger: boolean, refreshFailed: boolean): 'fresh' | 'stale' {
  return hasLoadedLedger && refreshFailed ? 'stale' : 'fresh';
}
export function investmentLedgerStaleLabel(language: InvestmentLanguage): string {
  return language === 'pt-BR' ? 'Os dados de investimentos exibidos podem estar desatualizados.' : 'Displayed investment data may be out of date.';
}
export function buildInvestmentMovement(input: MovementInput, language: InvestmentLanguage = 'en'): Record<string, unknown> | InputError {
  const amountCents = parseInvestmentCents(input.amount, input.kind === 'valuation_adjustment', language);
  if (amountCents === undefined) return { field: 'amount' };
  if (input.kind !== 'valuation_adjustment' && !input.investmentName.trim()) return { field: 'investmentName' };
  if (input.kind !== 'valuation_adjustment' && !input.institutionName.trim()) return { field: 'institutionName' };
  const status = input.status ?? 'completed';
  if (status === 'completed' && input.kind !== 'valuation_adjustment' && !input.accountId) return { field: 'accountId' };
  const investmentName = input.kind === 'valuation_adjustment' ? undefined : input.investmentName.trim();
  const institutionName = input.kind === 'valuation_adjustment' ? undefined : input.institutionName.trim();
  const reason = input.reason?.trim() || (input.kind === 'valuation_adjustment' ? 'Investment valuation adjustment' : `${input.kind === 'contribution' ? 'Investment application' : 'Investment withdrawal'}: ${investmentName} — ${institutionName}`);
  return { householdId: input.householdId, kind: input.kind, movementDate: input.movementDate, amountCents, reason, ...(status === 'planned' ? { status } : {}),
    ...(investmentName ? { investmentName, institutionName } : {}),
    ...(input.kind === 'contribution' && input.accountId ? { sourceAccountId: input.accountId } : {}),
    ...(input.kind === 'withdrawal' && input.accountId ? { destinationAccountId: input.accountId } : {}) };
}

export function InvestmentManager({ householdId }: { readonly householdId: string }) {
  const { language, t } = useLanguage();
  const [ledger, setLedger] = useState<Ledger | null>(null);
  const [refreshFailed, setRefreshFailed] = useState(false);
  const [accounts, setAccounts] = useState<readonly Account[]>([]);
  const [loading, setLoading] = useState(true);
  const [paging, setPaging] = useState(false);
  const [busy, setBusy] = useState(false);
  const [kind, setKind] = useState<Kind>('contribution');
  const [actionMovementId, setActionMovementId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [fieldError, setFieldError] = useState<string | null>(null);
  const [reverseId, setReverseId] = useState<string | null>(null);
  const [removalMovement, setRemovalMovement] = useState<Movement | null>(null);
  const [audits, setAudits] = useState<Readonly<Record<string, AuditPage>>>({});
  const [auditBusyId, setAuditBusyId] = useState<string | null>(null);
  const [auditOpenId, setAuditOpenId] = useState<string | null>(null);
  const [entryDialogOpen, setEntryDialogOpen] = useState(false);
  const reverseButtons = useRef<Record<string, HTMLButtonElement | null>>({});
  const actionMenuButtons = useRef<Record<string, HTMLElement | null>>({});
  const loadSequence = useRef(0);
  const money = (cents: number) => new Intl.NumberFormat(language === 'pt-BR' ? 'pt-BR' : 'en-US', { currency: 'BRL', style: 'currency' }).format(cents / 100);
  const date = (day: string) => new Intl.DateTimeFormat(language === 'pt-BR' ? 'pt-BR' : 'en-US', { timeZone: 'UTC', dateStyle: 'medium' }).format(new Date(`${day}T12:00:00Z`));
  const label = (value: Kind) => t(value === 'contribution' ? 'Contribution' : value === 'withdrawal' ? 'Withdrawal' : 'Valuation adjustment');
  const failure = (status: number, fallback: string) => status === 409 ? t('The change would make an investment daily closing balance negative, or the entry has already changed.') : status === 400 ? t('Check the date, amount, reason, and required account or product.') : t(fallback);

  const load = useCallback(async (cursor?: Cursor) => {
    const sequence = ++loadSequence.current;
    const append = cursor != null;
    if (append) setPaging(true); else setLoading(true);
    try {
      const query = new URLSearchParams({ householdId, limit: '50' });
      if (cursor) { query.set('cursorCreatedAt', cursor.createdAt); query.set('cursorId', cursor.id); }
      const [ledgerResponse, accountResponse] = await Promise.all([fetch(`/api/v1/investments?${query}`, { cache: 'no-store' }), append ? Promise.resolve(null) : fetch(`/api/v1/accounts?householdId=${encodeURIComponent(householdId)}&limit=100`, { cache: 'no-store' })]);
      if (!ledgerResponse.ok || (accountResponse !== null && !accountResponse.ok)) throw new Error(t('Investments could not be loaded. Try again.'));
      const next = await ledgerResponse.json() as Ledger;
      if (sequence !== loadSequence.current) return;
      setLedger((current) => { if (!append || current === null) return next; const seen = new Set(current.items.map((item) => item.id)); return { ...next, items: [...current.items, ...next.items.filter((item) => !seen.has(item.id))] }; });
      if (accountResponse) { const available = await accountResponse.json() as readonly Account[]; if (sequence !== loadSequence.current) return; setAccounts(available.filter((account) => account.active)); }
      setError(null); setRefreshFailed(false);
    } catch (cause) { if (sequence === loadSequence.current) { setRefreshFailed(true); setError(cause instanceof Error ? cause.message : t('Investments could not be loaded. Try again.')); } }
    finally { if (sequence === loadSequence.current) { setLoading(false); setPaging(false); } }
  }, [householdId, t]);
  useRegisterRefreshHandler(load);
  useEffect(() => { void load(); }, [load]);

  async function saveMovement(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); const form = event.currentTarget; const data = new FormData(form);
    const status = 'completed' as const;
    const payload = buildInvestmentMovement({ householdId, kind, movementDate: String(data.get('movementDate') ?? ''), amount: String(data.get('amount') ?? ''), investmentName: String(data.get('investmentName') ?? ''), institutionName: String(data.get('institutionName') ?? ''), accountId: String(data.get('accountId') ?? ''), status }, language);
    if ('field' in payload) { const key = payload.field; setFieldError(key as string); setError(t(key === 'amount' ? 'Enter a nonzero amount in exact cents.' : key === 'investmentName' ? 'Enter an investment or product name.' : key === 'institutionName' ? 'Enter a bank or brokerage name.' : 'Choose a financial account.')); return; }
    setFieldError(null); setError(null); setBusy(true);
    try { const response = await fetch('/api/v1/investments/movements', { method: 'POST', headers: { 'content-type': 'application/json', 'idempotency-key': createIdempotencyKey() }, body: JSON.stringify(payload) });
      if (!response.ok) throw new Error(failure(response.status, 'Investment movement could not be saved.'));
      form.reset(); setKind('contribution'); setMessage(t('Investment movement saved.')); setEntryDialogOpen(false); await load();
    } catch (cause) { setError(cause instanceof Error ? cause.message : t('Investment movement could not be saved.')); }
    finally { setBusy(false); }
  }
  async function completeMovement(event: FormEvent<HTMLFormElement>, movement: Movement) {
    event.preventDefault();
    const accountId = String(new FormData(event.currentTarget).get('accountId') ?? '');
    if (movement.kind !== 'valuation_adjustment' && !accountId) { setError(t('Choose a financial account.')); return; }
    setError(null); setBusy(true);
    try {
      const response = await fetch(`/api/v1/investments/movements/${movement.id}/complete`, {
        method: 'POST', headers: { 'content-type': 'application/json', 'idempotency-key': createIdempotencyKey() },
        body: JSON.stringify({ householdId, ...(accountId ? { accountId } : {}) }),
      });
      if (!response.ok) throw new Error(failure(response.status, 'Investment movement could not be completed.'));
      setActionMovementId(null); setMessage(t('Investment movement completed.')); await load();
    } catch (cause) { setError(cause instanceof Error ? cause.message : t('Investment movement could not be completed.')); }
    finally { setBusy(false); }
  }
  async function reverse(event: FormEvent<HTMLFormElement>, movement: Movement) {
    event.preventDefault(); const reason = String(new FormData(event.currentTarget).get('reason') ?? '').trim();
    if (!reason) { setFieldError('reverseReason'); setError(t('Enter a reason for reversal.')); return; }
    setFieldError(null); setError(null); setBusy(true);
    try { const response = await fetch(`/api/v1/investments/movements/${movement.id}/reverse`, { method: 'POST', headers: { 'content-type': 'application/json', 'idempotency-key': createIdempotencyKey() }, body: JSON.stringify({ householdId, reason }) });
      if (!response.ok) throw new Error(failure(response.status, 'Investment reversal could not be saved.'));
      setReverseId(null); setAudits((current) => { const next = { ...current }; delete next[movement.id]; return next; }); setMessage(t('Investment movement reversed.')); await load(); requestAnimationFrame(() => actionMenuButtons.current[movement.id]?.focus());
    } catch (cause) { setError(cause instanceof Error ? cause.message : t('Investment reversal could not be saved.')); }
    finally { setBusy(false); }
  }
  async function permanentlyRemoveMovement() {
    if (!removalMovement) return;
    const movement = removalMovement;
    setError(null); setBusy(true);
    try {
      const response = await fetch(`/api/v1/investments/movements/${movement.id}/remove`, {
        method: 'POST', headers: { 'content-type': 'application/json', 'idempotency-key': createIdempotencyKey() },
        body: JSON.stringify({ householdId }),
      });
      if (!response.ok) throw new Error(response.status === 409 ? t('The movement affects a closed month or would make the investment balance invalid.') : failure(response.status, 'Investment movement could not be removed.'));
      setRemovalMovement(null);
      setAudits((current) => { const next = { ...current }; delete next[movement.id]; return next; });
      setMessage(t('Investment movement removed permanently. The related account balance was compensated.'));
      await load();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : t('Investment movement could not be removed.'));
    } finally { setBusy(false); }
  }
  async function loadAudit(id: string, cursor?: Cursor) {
    if (cursor === undefined && audits[id]) return; setAuditBusyId(id);
    try { const query = new URLSearchParams({ householdId, limit: '20' }); if (cursor) { query.set('cursorCreatedAt', cursor.createdAt); query.set('cursorId', cursor.id); }
      const response = await fetch(`/api/v1/investments/movements/${id}/audit?${query}`, { cache: 'no-store' }); if (!response.ok) throw new Error(t('Audit history could not be loaded. Try again.'));
      const page = await response.json() as AuditPage;
      setAudits((current) => { const previous = current[id]; if (!cursor || !previous) return { ...current, [id]: page }; const seen = new Set(previous.items.map((item) => item.id)); return { ...current, [id]: { ...page, items: [...previous.items, ...page.items.filter((item) => !seen.has(item.id))] } }; });
    } catch (cause) { setError(cause instanceof Error ? cause.message : t('Audit history could not be loaded. Try again.')); }
    finally { setAuditBusyId(null); }
  }

  const ledgerStatus = investmentLedgerRefreshStatus(ledger !== null, refreshFailed);
  return <section className="investment-manager" aria-label={t('Investment ledger')}>
    <section className="investment-readout" aria-labelledby="investment-balance-title">
      <div className="investment-summary-heading"><div><span className="investment-summary-help"><button aria-describedby="investment-balance-help" aria-label={t('About investment balance')} type="button">?</button><span className="investment-summary-tooltip" id="investment-balance-help" role="tooltip">{t('This household investment balance is the total of completed investment movements. It is not the sum of account balances.')}</span></span><p className="panel-kicker">{t('Household patrimony')}</p></div><strong className="investment-total">{loading && ledger === null ? <LoadingIndicator label={t('Loading investments…')} size="section" /> : money(ledger?.balanceCents ?? 0)}</strong></div>
      <h2 id="investment-balance-title">{t('Consolidated investment balance')}</h2>
      {ledgerStatus === 'stale' ? <p role="status">{investmentLedgerStaleLabel(language)}</p> : null}
    </section>
    {error && ledger === null ? <div className="dashboard-error" role="alert"><h2>{t('Investments could not be loaded. Try again.')}</h2><button type="button" className="button button-secondary" onClick={() => void load()}>{t('Try again')}</button></div> : null}
    {message ? <p className="form-success" role="status">{message}</p> : null}
    {ledger !== null ? <>
      <header className="investment-section-heading"><h2>{t('Investment activity')}</h2><div className="investment-heading-actions"><RefreshButton disabled={loading} /><button className="button button-primary" disabled={loading} onClick={() => { setError(null); setFieldError(null); setEntryDialogOpen(true); }} type="button">{t('Add movement')}</button></div></header>
      {ledger.items.length > 0 ? <section className="investment-history" aria-labelledby="investment-history-title"><div className="investment-history-heading"><h2 id="investment-history-title">{t('Movement history')}</h2></div><ul className="investment-rows">{ledger.items.map((movement) => { const effective = movement.status === 'completed'; const signed = movement.kind === 'withdrawal' ? -movement.amountCents : movement.amountCents; const audit = audits[movement.id]; return <li className="investment-row" key={movement.id}><div><div className="investment-row-main"><div><strong>{label(movement.kind)}</strong><span className="investment-row-meta">{date(movement.movementDate)} · {t(movement.status === 'planned' ? 'Planned' : effective ? 'Completed' : 'Reversed')}</span></div><strong className="investment-row-amount">{signed < 0 ? '−' : '+'}{money(Math.abs(signed))}</strong></div>{movement.status === 'planned' ? <p>{t('This planned movement has no effect on the investment or account balances yet.')}</p> : !effective ? <p>{t('Reversed entry has no effective balance change.')}</p> : null}</div>
      {movement.investmentName ? <p>{t('Product')}: {movement.investmentName}</p> : null}{movement.institutionName ? <p>{t('Bank or brokerage')}: {movement.institutionName}</p> : null}{movement.kind === 'valuation_adjustment' ? <p>{t('No account impact')}</p> : <p>{t('Linked account')}: {movement.accountName ?? t('Unavailable')} · {t('Account impact')}: {money(effective ? movement.accountImpactCents : 0)}</p>}{movement.reversalReason ? <p>{t('Reversal reason')}: {movement.reversalReason}</p> : null}
      <div className="row-actions">{movement.status === 'planned' ? <button className="button button-primary" type="button" disabled={busy} onClick={() => setActionMovementId(actionMovementId === movement.id ? null : movement.id)}>{t('Complete')}</button> : null}{effective ? <button className="button button-secondary" type="button" ref={(element) => { reverseButtons.current[movement.id] = element; }} onClick={() => setReverseId(movement.id)}>{t('Reverse')}</button> : null}<ActionMenu triggerRef={(element) => { actionMenuButtons.current[movement.id] = element; }}><button className="button button-danger" type="button" disabled={busy} onClick={() => { setError(null); setRemovalMovement(movement); }}>{t('Remove permanently')}</button><button className="button button-secondary" type="button" aria-expanded={auditOpenId === movement.id} onClick={() => { const next = auditOpenId === movement.id ? null : movement.id; setAuditOpenId(next); if (next) void loadAudit(movement.id); }}>{t('Audit')}</button></ActionMenu></div>
      {actionMovementId === movement.id ? <form className="investment-reverse" onSubmit={(event) => void completeMovement(event, movement)}><p>{t('Choose the financial account that will receive or fund this completed movement.')}</p>{movement.kind !== 'valuation_adjustment' ? <label>{movement.kind === 'contribution' ? t('Source account') : t('Destination account')}<select name="accountId" defaultValue=""><option value="">{t('Choose an account')}</option>{accounts.map((account) => <option key={account.id} value={account.id}>{account.name}</option>)}</select></label> : null}<div className="row-actions"><button className="button button-primary" type="submit" disabled={busy}>{busy ? t('Saving…') : t('Mark completed')}</button><button className="button button-secondary" type="button" onClick={() => setActionMovementId(null)}>{t('Cancel')}</button></div></form> : null}
      {reverseId === movement.id ? <form className="investment-reverse" noValidate onSubmit={(event) => void reverse(event, movement)}><p>{t('Reverse this movement?')} {date(movement.movementDate)} · {money(Math.abs(signed))}</p><label>{t('Reason for reversal')}<input name="reason" maxLength={240} required aria-invalid={fieldError === 'reverseReason'} aria-describedby={fieldError === 'reverseReason' ? 'investment-error' : undefined} /></label><div className="row-actions"><button className="button button-secondary" type="submit" disabled={busy}>{busy ? t('Saving…') : t('Confirm reversal')}</button><button className="text-button" type="button" onClick={() => { setReverseId(null); reverseButtons.current[movement.id]?.focus(); }}>{t('Cancel')}</button></div></form> : null}
      {auditOpenId === movement.id ? <div className="investment-audit">{auditBusyId === movement.id && !audit ? <p role="status">{t('Loading audit history…')}</p> : audit?.items.length === 0 ? <p>{t('No audit events found.')}</p> : <ul>{audit?.items.map((entry) => <li key={entry.id}><strong>{t(investmentAuditAction(entry.action))}</strong> · {t('Actor')}: {entry.actor_user_id} · <time>{new Date(entry.created_at).toLocaleString(language === 'pt-BR' ? 'pt-BR' : 'en-US')}</time><pre>{JSON.stringify({ before: entry.previous_state, after: entry.subsequent_state }, null, 2)}</pre></li>)}</ul>}{audit?.nextCursor ? <button className="text-button" type="button" disabled={auditBusyId === movement.id} onClick={() => void loadAudit(movement.id, audit.nextCursor)}>{auditBusyId === movement.id ? t('Loading…') : t('Load more audit events')}</button> : null}</div> : null}</li>; })}</ul>{ledger.nextCursor ? <button className="button button-secondary" type="button" disabled={paging} onClick={() => void load(ledger.nextCursor)}>{paging ? t('Loading…') : t('Load more movements')}</button> : null}</section> : <p className="empty-state">{t('No investment movements yet. Add the first one to see the totals.')}</p>}
    </> : null}
    {entryDialogOpen && ledger !== null ? <AppDialog onClose={() => { setEntryDialogOpen(false); setError(null); setFieldError(null); }} title={t('Add movement')} titleId="investment-entry-title"><p className="app-modal-copy">{t('Register the investment, its bank or brokerage, the account used, value, and date.')}</p><form className="resource-form" noValidate onSubmit={(event) => void saveMovement(event)}>
      <div className="form-pair"><label>{t('Movement type')}<select name="kind" value={kind} onChange={(event) => setKind(event.target.value as Kind)}><option value="contribution">{t('Contribution')}</option><option value="withdrawal">{t('Withdrawal')}</option></select></label><label>{t('Investment or product name')}<input name="investmentName" maxLength={160} required aria-invalid={fieldError === 'investmentName'} aria-describedby={fieldError === 'investmentName' ? 'investment-error' : undefined} /></label></div>
      <div className="form-pair"><label>{t('Bank or brokerage')}<input name="institutionName" maxLength={160} required aria-invalid={fieldError === 'institutionName'} aria-describedby={fieldError === 'institutionName' ? 'investment-error' : undefined} /></label><label>{t('Amount (BRL)')}<MoneyInput name="amount" required aria-invalid={fieldError === 'amount'} aria-describedby={fieldError === 'amount' ? 'investment-error' : undefined} /></label></div>
      <div className="form-pair"><label>{t('Movement date')}<input name="movementDate" type="date" defaultValue={todayInBrazil()} required aria-invalid={fieldError === 'movementDate'} aria-describedby={fieldError === 'movementDate' ? 'investment-error' : undefined} /></label><label>{kind === 'contribution' ? t('Source account') : t('Destination account')}<select name="accountId" defaultValue="" required aria-invalid={fieldError === 'accountId'} aria-describedby={fieldError === 'accountId' ? 'investment-error' : undefined}><option value="">{t('Choose an account')}</option>{accounts.map((account) => <option value={account.id} key={account.id}>{account.name}</option>)}</select></label></div>
      {error ? <p id="investment-error" className="form-error" role="alert">{error}</p> : null}<button className="button button-primary" type="submit" disabled={busy || loading}>{busy ? t('Saving…') : t('Save movement')}</button></form></AppDialog> : null}
    {removalMovement ? <AppDialog onClose={() => { if (!busy) setRemovalMovement(null); }} title={t('Remove investment movement?')}><p className="app-modal-copy">{t('This permanently removes the investment movement and its audit history. Any linked account posting remains in the ledger and is offset by an audited compensating entry.')}</p>{error ? <p className="form-error" role="alert">{error}</p> : null}<div className="resource-actions"><button className="button button-danger" disabled={busy} onClick={() => void permanentlyRemoveMovement()} type="button">{busy ? t('Removing…') : t('Confirm permanent removal')}</button><button className="button button-secondary" disabled={busy} onClick={() => { setError(null); setRemovalMovement(null); }} type="button">{t('Keep record')}</button></div></AppDialog> : null}
    {error && ledger !== null && !entryDialogOpen ? <p className="form-error" role="alert">{error}</p> : null}
  </section>;
}
