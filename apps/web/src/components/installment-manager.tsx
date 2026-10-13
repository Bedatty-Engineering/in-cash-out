'use client';

import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { RefreshButton, useCurrentHouseholdId, useRegisterRefreshHandler } from './app-shell';
import { LoadingIndicator } from './loading-indicator';
import { formatIncomeMoney } from './income-display';
import { createIdempotencyKey } from '../lib/idempotency-key';
import { useLanguage } from './language-provider';
import { MoneyInput } from './money-input';
import { AppDialog } from './app-dialog';
import { ActionMenu } from './action-menu';
import { useAppConfirmation } from './confirmation-dialog';

interface Installment { readonly id: string; readonly transactionId: string; readonly installmentNumber: number; readonly amountCents: number; readonly dueDate: string; readonly accountingPeriod: string; readonly status: string; readonly individuallyEditedAt?: string | null; }
interface Plan { readonly id: string; readonly description: string; readonly totalAmountCents: number; readonly installmentCount: number; readonly purchaseDate: string; readonly firstDueDate: string; readonly responsibleParty: string; readonly status: string; readonly paidCount: number; readonly activeAmountCents: number; readonly installments?: readonly Installment[]; }
interface AuditEvent { readonly id: string; readonly action: string; readonly entityType: string; readonly createdAt: string; readonly previousState: Record<string, unknown> | null; readonly subsequentState: Record<string, unknown> | null; }
interface AuditCursor { readonly createdAt: string; readonly id: string; }

const today = () => new Date().toISOString().slice(0, 10);

export function InstallmentManager() {
  const { language, t } = useLanguage();
  const { requestConfirmation, confirmationDialog } = useAppConfirmation();
  const money = (cents: number) => formatIncomeMoney(cents, language);
  const householdId = useCurrentHouseholdId();
  const [plans, setPlans] = useState<readonly Plan[]>([]);
  const [selected, setSelected] = useState<Plan | null>(null);
  const [audit, setAudit] = useState<readonly AuditEvent[]>([]);
  const [auditCursor, setAuditCursor] = useState<AuditCursor | null>(null);
  const [auditLoading, setAuditLoading] = useState(false);
  const [auditError, setAuditError] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [showForm, setShowForm] = useState(false);
  const [deletingPlan, setDeletingPlan] = useState<Plan | null>(null);
  const [expandedPlanId, setExpandedPlanId] = useState<string | null>(null);
  const [editId, setEditId] = useState('');
  const [editScope, setEditScope] = useState<'occurrence' | 'series'>('occurrence');

  const load = useCallback(async () => {
    if (!householdId) return;
    setLoaded(false);
    try {
      const response = await fetch(`/api/v1/installment-plans?householdId=${encodeURIComponent(householdId)}&limit=50`, { cache: 'no-store' });
      if (!response.ok) throw new Error();
      const data = await response.json() as { items: Plan[] };
      setPlans(data.items);
      if (selected) {
        const detail = await fetch(`/api/v1/installment-plans/${selected.id}?householdId=${encodeURIComponent(householdId)}`, { cache: 'no-store' });
        if (detail.ok) setSelected(await detail.json() as Plan);
      }
      setError('');
    } catch { setError('Installment plans could not be loaded. Try again.'); }
    setLoaded(true);
  }, [householdId, selected]);
  useRegisterRefreshHandler(load);
  useEffect(() => { void load(); }, [householdId]);

  async function fetchAuditPage(planId: string, cursor: AuditCursor | null, append: boolean) {
    if (!householdId) return;
    const query = new URLSearchParams({ householdId, limit: '20' });
    if (cursor) {
      query.set('cursorCreatedAt', cursor.createdAt);
      query.set('cursorId', cursor.id);
    }
    setAuditLoading(true);
    setAuditError(false);
    try {
      const response = await fetch(`/api/v1/installment-plans/${planId}/audit?${query}`, { cache: 'no-store' });
      if (!response.ok) throw new Error();
      const page = await response.json() as { items: AuditEvent[]; nextCursor: AuditCursor | null };
      setAudit((current) => append ? [...current, ...page.items.filter((event) => !current.some((item) => item.id === event.id))] : page.items);
      setAuditCursor(page.nextCursor);
    } catch { setAuditError(true); }
    setAuditLoading(false);
  }

  async function openPlan(plan: Plan) {
    if (!householdId) return;
    setExpandedPlanId(plan.id);
    setAudit([]);
    setAuditCursor(null);
    setAuditError(false);
    const detailRequest = fetch(`/api/v1/installment-plans/${plan.id}?householdId=${encodeURIComponent(householdId)}`, { cache: 'no-store' });
    const auditRequest = fetchAuditPage(plan.id, null, false);
    const detail = await detailRequest;
    if (detail.ok) setSelected(await detail.json() as Plan);
    else setError('Installment plans could not be loaded. Try again.');
    await auditRequest;
  }

  async function createPlan(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); if (!householdId) return;
    const form = new FormData(event.currentTarget);
    const payload = { householdId, description: String(form.get('description')), totalAmountCents: Math.round(Number(form.get('total')) * 100), installmentCount: Number(form.get('count')), purchaseDate: String(form.get('purchaseDate')), firstDueDate: String(form.get('firstDueDate')), responsibleParty: String(form.get('responsibleParty')), initialStatus: String(form.get('initialStatus')) };
    setSaving(true); setError('');
    try {
      const response = await fetch('/api/v1/installment-plans', { method: 'POST', headers: { 'content-type': 'application/json', 'idempotency-key': createIdempotencyKey() }, body: JSON.stringify(payload) });
      if (!response.ok) throw new Error(response.status === 409 ? 'The plan could not be created with these amounts.' : 'The plan could not be created. Check the values and try again.');
      const plan = await response.json() as Plan; setShowForm(false); setNotice('Installment plan created.'); await load(); await openPlan(plan);
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'The plan could not be created.'); }
    setSaving(false);
  }

  async function mutate(path: string, method: string, body?: Record<string, unknown>, confirmation?: string, targetPlan?: Plan) {
    const plan = targetPlan ?? selected;
    if (!householdId || !plan) return;
    if (confirmation && !await requestConfirmation({ title: t('Confirm change'), message: confirmation, confirmLabel: t('Save changes'), cancelLabel: t('Cancel'), tone: 'primary' })) return;
    setSaving(true); setError('');
    try {
      const response = await fetch(path, { method, headers: { 'content-type': 'application/json', 'idempotency-key': createIdempotencyKey() }, ...(body ? { body: JSON.stringify(body) } : {}) });
      if (!response.ok) {
        const data = await response.json().catch(() => ({})) as { detail?: string; error?: string };
        throw new Error(data.detail ?? data.error ?? (response.status === 409 ? 'This change conflicts with protected installments. Adjust the total or eligible schedule.' : 'The action could not be completed.'));
      }
      setNotice('Installment plan updated.'); await load(); await openPlan(plan);
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'The action could not be completed.'); }
    setSaving(false);
  }

  async function saveOccurrence(event: FormEvent<HTMLFormElement>, occurrence: Installment) {
    event.preventDefault(); if (!selected || !householdId) return;
    const data = new FormData(event.currentTarget);
    const dueDate = String(data.get('dueDate'));
    const payload: Record<string, unknown> = { editScope, dueDate, accountingPeriod: String(data.get('competence')), amountCents: Math.round(Number(data.get('amount')) * 100) };
    await mutate(`/api/v1/installment-plans/${selected.id}/installments/${occurrence.id}?householdId=${encodeURIComponent(householdId)}`, 'PATCH', payload, t('Save this installment adjustment? Eligible future amounts may be redistributed, and this change will be audited.'));
    setEditId('');
  }

  async function pay(occurrence: Installment) {
    if (!selected || !householdId || !await requestConfirmation({ title: t('Confirm payment'), message: `${t('Record installment')} ${occurrence.installmentNumber} ${t('as paid now?')}`, confirmLabel: t('Record payment'), cancelLabel: t('Cancel'), tone: 'success' })) return;
    setSaving(true); setError('');
    try {
      if (occurrence.status === 'planned') {
        const confirmResponse = await fetch(`/api/v1/transactions/${occurrence.transactionId}/confirm?householdId=${encodeURIComponent(householdId)}`, { method: 'POST', headers: { 'idempotency-key': createIdempotencyKey() } });
        if (!confirmResponse.ok) throw new Error('The installment could not be confirmed.');
      }
      const response = await fetch(`/api/v1/transactions/${occurrence.transactionId}/settle?householdId=${encodeURIComponent(householdId)}`, { method: 'POST', headers: { 'content-type': 'application/json', 'idempotency-key': createIdempotencyKey() }, body: JSON.stringify({ settledAt: new Date().toISOString() }) });
      if (!response.ok) throw new Error('The installment could not be recorded as paid.');
      await openPlan(selected); await load(); setNotice('Payment recorded.');
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'The payment could not be recorded.'); }
    setSaving(false);
  }

  async function permanentlyDeletePlan(plan: Plan) {
    if (!householdId) return;
    setSaving(true);
    setError('');
    try {
      const response = await fetch(`/api/v1/installment-plans/${plan.id}?householdId=${encodeURIComponent(householdId)}`, {
        method: 'DELETE', headers: { 'idempotency-key': createIdempotencyKey() },
      });
      if (!response.ok) throw new Error(response.status === 409
        ? 'This plan affects a closed competence or linked financial history. Resolve it before deleting.'
        : 'The installment plan could not be permanently deleted.');
      setPlans((current) => current.filter((candidate) => candidate.id !== plan.id));
      setSelected((current) => current?.id === plan.id ? null : current);
      setDeletingPlan(null);
      setNotice('Installment plan permanently deleted.');
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'The installment plan could not be permanently deleted.');
    }
    setSaving(false);
  }

  if (!householdId || !loaded) return <LoadingIndicator label={t('Loading installment plans…')} size="section" />;
  return <div className="installment-manager">
    {confirmationDialog}
    <section className="account-total installment-total" aria-label={t('Purchase schedule')}>
      <div><div className="account-total-kicker-row"><span className="panel-kicker">{t('Installments')}</span></div><h2>{t('Purchase schedules')}</h2></div>
      <p className="account-total-count">{plans.length}</p>
      <div className="account-total-breakdown"><span>{t('Active plans')} <strong>{plans.filter((plan) => plan.status === 'active').length}</strong></span><span>{t('Active balance')} <strong>{money(plans.reduce((sum, plan) => sum + plan.activeAmountCents, 0))}</strong></span><span>{t('Paid installments')} <strong>{plans.reduce((sum, plan) => sum + plan.paidCount, 0)}</strong></span></div>
    </section>
    <header className="account-list-heading installment-section-heading"><h2 id="plans-title">{t('Your plans')}</h2><div className="account-list-actions"><RefreshButton disabled={!loaded} /><button className="button button-primary" type="button" onClick={() => setShowForm(true)}>{t('Add installment plan')}</button></div></header>
    {error ? <p className="form-error" role="alert">{t(error)}</p> : null}{notice ? <p className="form-success" role="status">{t(notice)}</p> : null}
    {showForm ? <AppDialog onClose={() => setShowForm(false)} title={t('New purchase')} titleId="installment-create-title"><p className="app-modal-copy">{t('The total is allocated in cents; any remainder goes to the final installment.')}</p><form className="resource-form" onSubmit={(event) => void createPlan(event)}>
      <label>{t('Purchase description')}<input name="description" required maxLength={160} /></label>
      <div className="form-pair"><label>{t('Total amount')}<MoneyInput name="total" required /></label><label>{t('Number of installments')}<input name="count" type="number" min="2" max="120" step="1" required /></label></div>
      <div className="form-pair"><label>{t('Purchase date')}<input name="purchaseDate" type="date" max={today()} required /></label><label>{t('First due date')}<input name="firstDueDate" type="date" required /></label></div>
      <div className="form-pair"><label>{t('Responsible party')}<select name="responsibleParty"><option value="shared">{t('Shared')}</option><option value="he">{t('He')}</option><option value="she">{t('She')}</option></select></label><label>{t('Initial status')}<select name="initialStatus"><option value="planned">{t('Planned')}</option><option value="pending">{t('Pending')}</option></select></label></div>
      <p className="muted-copy">{t('Each installment starts with the accounting month of its due date. Account and category can be added to installments later.')}</p><button className="button button-primary" disabled={saving} type="submit">{saving ? t('Creating…') : t('Create plan')}</button>
    </form></AppDialog> : null}
    <section className="account-card installment-list-card" aria-labelledby="plans-title">
      {plans.length === 0 ? <div className="empty-state"><span className="empty-mark" aria-hidden="true">＋</span><h3>{t('No installment plans yet')}</h3><p>{t('Create a purchase schedule to see each amount, due date, and payment status.')}</p></div> : plans.map((plan) => (
        <article className="resource-row installment-resource-row" key={plan.id}>
          <div className="installment-rule-heading">
            <div className="installment-rule-copy">
              <h3>{plan.description}</h3>
              <p>{t('Purchased')} {plan.purchaseDate} · {plan.paidCount}/{plan.installmentCount} {t('paid')} · {t('Plan total')} {money(plan.totalAmountCents)}</p>
              <strong>{money(plan.activeAmountCents)} <small>{t('active balance')}</small></strong>
            </div>
            <div className="installment-resource-actions">
              <span className={`status-pill ${plan.status === 'active' ? 'status-active' : 'status-cancelled'}`}>{t(plan.status === 'active' ? 'Active' : 'Cancelled')}</span>
              <ActionMenu>
                {plan.status === 'active' ? <button className="button button-secondary" disabled={saving} onClick={() => void mutate(`/api/v1/installment-plans/${plan.id}/cancel?householdId=${encodeURIComponent(householdId)}`, 'POST', undefined, t('Cancel this plan? Only future unpaid installments will be canceled; paid installments and audit history remain.'), plan)} type="button">{t('Cancel future installments')}</button> : null}
                <button className="button button-danger" onClick={() => setDeletingPlan(plan)} type="button">{t('Delete installment plan')}</button>
              </ActionMenu>
            </div>
          </div>
          <details className="installment-occurrences" open={expandedPlanId === plan.id} onToggle={(event) => {
            if (event.currentTarget.open && expandedPlanId !== plan.id) void openPlan(plan);
            else if (!event.currentTarget.open && expandedPlanId === plan.id) setExpandedPlanId(null);
          }}>
            <summary>{t('View installments')} ({plan.installmentCount})</summary>
            {selected?.id === plan.id && selected.installments ? <div className="installment-inline-detail">
              <form className="installment-total-form" onSubmit={(event) => { event.preventDefault(); const total = Math.round(Number(new FormData(event.currentTarget).get('total')) * 100); void mutate(`/api/v1/installment-plans/${plan.id}?householdId=${encodeURIComponent(householdId)}`, 'PATCH', { totalAmountCents: total }, t('Change plan total and redistribute across unpaid installments? Paid, canceled, and individually edited installments will stay unchanged.'), plan); }}><label>{t('Change plan total')}<MoneyInput defaultAmountCents={selected.totalAmountCents} name="total" /></label><button className="text-button" disabled={saving} type="submit">{t('Recalculate unpaid installments')}</button></form>
              <ol className="installment-sequence">{selected.installments.map((item) => <li className="installment-item" key={item.id}><div className="installment-index">{String(item.installmentNumber).padStart(2, '0')}</div><div className="installment-item-copy"><strong>{t('Installment')} {item.installmentNumber} {t('of')} {selected.installmentCount}</strong><span>{t('Due')} {item.dueDate} · {t('competence')} {item.accountingPeriod} · {money(item.amountCents)}</span>{item.individuallyEditedAt ? <small>{t('Individually edited')} · {t('protected from series changes')}</small> : null}</div><span className={`status-pill status-${item.status}`}>{t(item.status)}</span><div className="installment-actions">{['planned', 'pending'].includes(item.status) ? <><button className="text-button" type="button" disabled={saving} onClick={() => void pay(item)}>{t('Record paid')}</button><button className="text-button text-button-muted" type="button" onClick={() => { setEditId(editId === item.id ? '' : item.id); setEditScope('occurrence'); }}>{t('Adjust')}</button></> : null}</div>{editId === item.id ? <form className="installment-edit-form" onSubmit={(event) => void saveOccurrence(event, item)}><label>{t('Due date')}<input type="date" name="dueDate" min={today()} defaultValue={item.dueDate} required /></label><label>{t('Accounting competence')}<input name="competence" type="month" defaultValue={item.accountingPeriod} required /></label><label>{t('Amount')}<MoneyInput defaultAmountCents={item.amountCents} name="amount" required /></label><label className="scope-choice"><input type="radio" name="scope" checked={editScope === 'occurrence'} onChange={() => setEditScope('occurrence')} />{t('This installment only')}</label><label className="scope-choice"><input type="radio" name="scope" checked={editScope === 'series'} onChange={() => setEditScope('series')} />{t('This and future eligible installments')}</label><p>{t('Changing this amount keeps the active plan total and redistributes the difference among eligible future installments. Paid, canceled, and individually edited rows remain unchanged.')}</p><button className="button button-primary" disabled={saving} type="submit">{t('Save audited adjustment')}</button></form> : null}</li>)}</ol>
              <details className="installment-audit"><summary>{t('Series audit history')} ({audit.length} {t('events')})</summary>{auditError ? <p className="form-error" role="alert">{t('Audit history could not be loaded.')}</p> : null}{audit.length === 0 && !auditLoading && !auditError ? <p>{t('No audit events available.')}</p> : <ol>{audit.map((event) => <li key={event.id}><strong>{t(event.entityType)} · {t(event.action)}</strong><time>{new Date(event.createdAt).toLocaleString(language === 'pt-BR' ? 'pt-BR' : 'en-US')}</time><pre>{JSON.stringify({ before: event.previousState, after: event.subsequentState }, null, 2)}</pre></li>)}</ol>}{auditCursor ? <button className="text-button" type="button" disabled={auditLoading} onClick={() => void fetchAuditPage(selected.id, auditCursor, true)}>{auditLoading ? t('Loading events…') : auditError ? t('Retry audit history') : t('Load more events')}</button> : auditError ? <button className="text-button" type="button" disabled={auditLoading} onClick={() => void fetchAuditPage(selected.id, null, audit.length > 0)}>{auditLoading ? t('Loading events…') : t('Retry audit history')}</button> : null}</details>
            </div> : <LoadingIndicator label={t('Loading installment plans…')} />}
          </details>
        </article>
      ))}
    </section>
    {deletingPlan ? <AppDialog onClose={() => { if (!saving) setDeletingPlan(null); }} title={t('Delete installment plan permanently?')}><p className="app-modal-copy">{t('This permanently deletes the installment plan, its installments, transaction history, account postings, and audit history. The linked account balance will change accordingly. This cannot be undone.')}</p>{error ? <p className="form-error" role="alert">{t(error)}</p> : null}<div className="resource-actions"><button className="button button-danger" disabled={saving} onClick={() => void permanentlyDeletePlan(deletingPlan)} type="button">{saving ? t('Deleting…') : t('Confirm permanent deletion')}</button><button className="button button-secondary" disabled={saving} onClick={() => { setError(''); setDeletingPlan(null); }} type="button">{t('Keep plan')}</button></div></AppDialog> : null}
  </div>;
}
