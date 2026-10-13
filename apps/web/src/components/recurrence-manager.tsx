'use client';

import { useCallback, useEffect, useState, type FormEvent } from 'react';

import { createIdempotencyKey } from '../lib/idempotency-key';
import { ActionMenu } from './action-menu';
import { AppDialog } from './app-dialog';
import { formatIncomeMoney } from './income-display';
import { LoadingIndicator } from './loading-indicator';
import { RefreshButton, useCurrentHouseholdId, useRegisterRefreshHandler } from './app-shell';
import { describePreviousSchedule } from './recurrence-history';
import { sumActiveRecurrenceAmounts } from './recurrence-summary';
import { useLanguage } from './language-provider';
import { MoneyInput } from './money-input';
import { useAppConfirmation } from './confirmation-dialog';

interface RecurrenceRule {
  readonly id: string;
  readonly description: string;
  readonly transactionType: 'income' | 'expense';
  readonly responsibleParty: 'he' | 'she' | 'shared';
  readonly amountCents: number;
  readonly amountMode: 'fixed' | 'average';
  readonly intervalUnit: 'day' | 'week' | 'month' | 'year';
  readonly intervalCount: number;
  readonly dueDay: number;
  readonly startDate: string;
  readonly endDate: string | null;
  readonly status: 'active' | 'paused';
  readonly editableOccurrences: readonly EditableOccurrence[];
}

interface EditableOccurrence {
  readonly id: string;
  readonly dueDate: string;
  readonly status: 'planned' | 'pending';
  readonly accountingPeriod: string;
  readonly description: string;
  readonly amountCents: number;
  readonly responsibleParty: 'he' | 'she' | 'shared';
}

interface OccurrenceHistoryEntry {
  readonly id: string;
  readonly occurrenceDate: string;
  readonly dueDate: string | null;
  readonly status: string;
  readonly transactionDescription: string;
  readonly amountCents: number;
  readonly responsibleParty: 'he' | 'she' | 'shared';
  readonly accountingPeriod: string | null;
  readonly individuallyEdited: boolean;
  readonly individuallyEditedAt: string | null;
  readonly cancellationReasonCode: string | null;
  readonly cancelledByUserId: string | null;
  readonly cancelledAt: string | null;
  readonly previousRuleSnapshot: Record<string, unknown> | null;
  readonly isDeleted: boolean;
  readonly createdAt: string;
  readonly updatedAt: string;
}

interface AuditEvent {
  readonly id: string;
  readonly entityType: string;
  readonly action: string;
  readonly actorUserId: string | null;
  readonly createdAt: string;
  readonly previousState: Record<string, unknown> | null;
  readonly subsequentState: Record<string, unknown> | null;
}

const units = ['day', 'week', 'month', 'year'] as const;

function formatOccurrenceDate(value: string, language: 'en' | 'pt-BR'): string {
  return new Date(`${value}T00:00:00.000Z`).toLocaleDateString(language === 'pt-BR' ? 'pt-BR' : 'en-US', {
    day: 'numeric', month: 'long', timeZone: 'UTC', year: 'numeric',
  });
}

function formatMoney(amountCents: number, language: 'en' | 'pt-BR'): string {
  return formatIncomeMoney(amountCents, language);
}

function formatHistoryTime(value: string, language: 'en' | 'pt-BR'): string {
  return new Date(value).toLocaleDateString(language === 'pt-BR' ? 'pt-BR' : 'en-US', { day: 'numeric', month: 'short', timeZone: 'UTC', year: 'numeric' });
}

function brazilToday(): string {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Sao_Paulo', year: 'numeric', month: '2-digit', day: '2-digit',
  }).formatToParts(new Date());
  const part = (type: string) => parts.find((item) => item.type === type)?.value ?? '';
  return `${part('year')}-${part('month')}-${part('day')}`;
}

function editableHistoryOccurrence(entry: OccurrenceHistoryEntry): EditableOccurrence | undefined {
  if (entry.isDeleted || !['planned', 'pending'].includes(entry.status)) return undefined;
  return {
    id: entry.id,
    dueDate: entry.dueDate ?? entry.occurrenceDate,
    status: entry.status as EditableOccurrence['status'],
    accountingPeriod: entry.accountingPeriod ?? entry.occurrenceDate.slice(0, 7),
    description: entry.transactionDescription,
    amountCents: entry.amountCents,
    responsibleParty: entry.responsibleParty,
  };
}

interface HistoryState {
  readonly items: readonly OccurrenceHistoryEntry[];
  readonly nextCursor: { readonly occurrenceDate: string; readonly id: string } | null;
  readonly loading: boolean;
  readonly error: boolean;
}

interface AuditState {
  readonly items: readonly AuditEvent[];
  readonly nextCursor: { readonly createdAt: string; readonly id: string } | null;
  readonly loading: boolean;
  readonly error: boolean;
}

function formatAccountingPeriod(value: unknown, language: 'en' | 'pt-BR'): string {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}/.test(value)) return 'Unspecified';
  const [year, month] = value.split('-').map(Number);
  return new Date(Date.UTC(year ?? 2000, (month ?? 1) - 1, 1)).toLocaleDateString(language === 'pt-BR' ? 'pt-BR' : 'en-US', { month: 'long', timeZone: 'UTC', year: 'numeric' });
}

function auditChangeSummaries(event: AuditEvent, language: 'en' | 'pt-BR', t: (text: string) => string): readonly string[] {
  const before = event.previousState;
  const after = event.subsequentState;
  if (before === null || after === null) return [];
  const labels: Record<string, string> = {
    description: 'Description', amount_cents: 'Amount', accounting_period: 'Accounting period',
    due_date: 'Due date', status: 'Status', transaction_type: 'Type', responsible_party: 'Responsible party',
  };
  return Object.entries(labels).flatMap(([key, label]) => {
    if (!(key in before) || !(key in after) || before[key] === after[key]) return [];
    const display = (value: unknown) => key === 'amount_cents' && typeof value === 'number'
      ? formatMoney(value, language)
      : key === 'accounting_period' ? formatAccountingPeriod(value, language)
        : ['status', 'transaction_type', 'responsible_party'].includes(key) ? t(String(value ?? 'None')) : String(value ?? t('None'));
    return [`${t(label)}: ${display(before[key])} → ${display(after[key])}`];
  });
}

function formatAuditAction(entityType: string, action: string, t: (text: string) => string): string {
  const entity = entityType === 'transactions' ? 'Transaction' : 'Occurrence';
  const verb = action.toLowerCase() === 'update' ? 'Updated' : action.toLowerCase() === 'delete' ? 'Deleted' : 'Created';
  return `${t(entity)} · ${t(verb)}`;
}

export function RecurrenceManager() {
  const { language, t } = useLanguage();
  const { requestConfirmation, confirmationDialog } = useAppConfirmation();
  const householdId = useCurrentHouseholdId();
  const [rules, setRules] = useState<readonly RecurrenceRule[]>([]);
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const [createOpen, setCreateOpen] = useState(false);
  const [deletingRule, setDeletingRule] = useState<RecurrenceRule | null>(null);
  const [createAmountMode, setCreateAmountMode] = useState<'fixed' | 'average'>('fixed');
  const [createIntervalUnit, setCreateIntervalUnit] = useState<'day' | 'week' | 'month' | 'year'>('month');
  const [editing, setEditing] = useState<string>();
  const [editAmountMode, setEditAmountMode] = useState<'fixed' | 'average'>('fixed');
  const [editIntervalUnit, setEditIntervalUnit] = useState<'day' | 'week' | 'month' | 'year'>('month');
  const [editScope, setEditScope] = useState('');
  const [selectedOccurrenceId, setSelectedOccurrenceId] = useState('');
  const [selectedAccountingPeriod, setSelectedAccountingPeriod] = useState('');
  const [historyByRuleId, setHistoryByRuleId] = useState<Readonly<Record<string, HistoryState>>>({});
  const [auditByOccurrenceId, setAuditByOccurrenceId] = useState<Readonly<Record<string, AuditState>>>({});
  const [expandedNextYearByRuleId, setExpandedNextYearByRuleId] = useState<Readonly<Record<string, boolean>>>({});
  const activeStipulatedAmountCents = sumActiveRecurrenceAmounts(rules);

  useEffect(() => {
    if (!message.startsWith('Recurrence created.')) return;
    const timeout = window.setTimeout(() => setMessage(''), 5000);
    return () => window.clearTimeout(timeout);
  }, [message]);

  const refresh = useCallback(async () => {
    if (householdId === undefined) return;
    setLoaded(false);
    const response = await fetch(`/api/v1/recurrences?householdId=${householdId}`, { cache: 'no-store' }).catch(() => undefined);
    if (response === undefined) {
      setMessage('Unable to load recurrence rules.');
      setLoaded(true);
      return;
    }
    if (response.ok) {
      setRules(await response.json() as readonly RecurrenceRule[]);
      setHistoryByRuleId({});
    }
    else setMessage('Unable to load recurrence rules.');
    setLoaded(true);
  }, [householdId]);

  async function loadHistory(ruleId: string, cursor: HistoryState['nextCursor'] = null) {
    if (householdId === undefined) return;
    const current = historyByRuleId[ruleId];
    if (current?.loading || (cursor !== null && (current?.nextCursor?.id !== cursor.id || current?.nextCursor?.occurrenceDate !== cursor.occurrenceDate))) return;
    setHistoryByRuleId((state) => ({ ...state, [ruleId]: { items: current?.items ?? [], nextCursor: current?.nextCursor ?? null, loading: true, error: false } }));
    const cursorQuery = cursor === null ? '' : `&cursorDate=${cursor.occurrenceDate}&cursorId=${cursor.id}`;
    const response = await fetch(`/api/v1/recurrences/${ruleId}/occurrences?householdId=${householdId}&limit=20${cursorQuery}`, { cache: 'no-store' }).catch(() => undefined);
    if (response === undefined || !response.ok) {
      setHistoryByRuleId((state) => ({ ...state, [ruleId]: { items: current?.items ?? [], nextCursor: current?.nextCursor ?? null, loading: false, error: true } }));
      return;
    }
    const page = await response.json() as { items: OccurrenceHistoryEntry[]; nextCursor: HistoryState['nextCursor'] };
    setHistoryByRuleId((state) => {
      const previous = state[ruleId];
      return { ...state, [ruleId]: { items: cursor === null ? page.items : [...(previous?.items ?? []), ...page.items], nextCursor: page.nextCursor, loading: false, error: false } };
    });
  }

  async function loadAudit(ruleId: string, occurrenceId: string, cursor: AuditState['nextCursor'] = null) {
    if (householdId === undefined) return;
    const current = auditByOccurrenceId[occurrenceId];
    if (current?.loading || (cursor !== null && (current?.nextCursor?.id !== cursor.id || current?.nextCursor?.createdAt !== cursor.createdAt))) return;
    setAuditByOccurrenceId((state) => ({ ...state, [occurrenceId]: { items: current?.items ?? [], nextCursor: current?.nextCursor ?? null, loading: true, error: false } }));
    const cursorQuery = cursor === null ? '' : `&cursorCreatedAt=${encodeURIComponent(cursor.createdAt)}&cursorId=${cursor.id}`;
    const response = await fetch(`/api/v1/recurrences/${ruleId}/occurrences/${occurrenceId}/audit?householdId=${householdId}&limit=20${cursorQuery}`, { cache: 'no-store' }).catch(() => undefined);
    if (response === undefined || !response.ok) {
      setAuditByOccurrenceId((state) => ({ ...state, [occurrenceId]: { items: current?.items ?? [], nextCursor: current?.nextCursor ?? null, loading: false, error: true } }));
      return;
    }
    let page: { items: AuditEvent[]; nextCursor: AuditState['nextCursor'] };
    try {
      const payload: unknown = await response.json();
      if (
        typeof payload !== 'object' || payload === null || !('items' in payload) ||
        !Array.isArray(payload.items) || !('nextCursor' in payload)
      ) {
        throw new Error('Invalid audit page response');
      }
      page = payload as { items: AuditEvent[]; nextCursor: AuditState['nextCursor'] };
    } catch {
      setAuditByOccurrenceId((state) => ({
        ...state,
        [occurrenceId]: {
          items: current?.items ?? [],
          nextCursor: current?.nextCursor ?? null,
          loading: false,
          error: true,
        },
      }));
      return;
    }
    setAuditByOccurrenceId((state) => {
      const previous = state[occurrenceId];
      return { ...state, [occurrenceId]: { items: cursor === null ? page.items : [...(previous?.items ?? []), ...page.items], nextCursor: page.nextCursor, loading: false, error: false } };
    });
  }

  useRegisterRefreshHandler(refresh);
  useEffect(() => { void refresh(); }, [refresh]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const formElement = event.currentTarget;
    if (householdId === undefined) return;
    const form = new FormData(formElement);
    const intervalCount = Number(form.get('intervalCount'));
    const intervalUnit = String(form.get('intervalUnit')) as 'day' | 'week' | 'month' | 'year';
    const amountMode = String(form.get('amountMode')) as 'fixed' | 'average';
    const amount = amountMode === 'average' ? 0 : Number(form.get('amount'));
    if (amountMode === 'fixed' && (!Number.isFinite(amount) || amount <= 0)) {
      setMessage('Enter an amount greater than zero.');
      return;
    }
    setBusy(true);
    setMessage('');
    const response = await fetch('/api/v1/recurrences', {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'idempotency-key': createIdempotencyKey() },
      body: JSON.stringify({
        householdId,
        description: String(form.get('description')),
        transactionType: 'expense',
        amountMode,
        amountCents: Math.round(amount * 100),
        responsibleParty: String(form.get('responsibleParty')),
        intervalUnit,
        intervalCount,
        ...(intervalUnit === 'month'
          ? { dueDay: Number(form.get('dueDay')) }
          : { startDate: String(form.get('startDate')) }),
        endDate: null,
      }),
    }).catch(() => undefined);
    setBusy(false);
    if (response === undefined || !response.ok) {
      setMessage('Unable to save this recurrence. Check the form and try again.');
      return;
    }
    formElement.reset();
    setCreateAmountMode('fixed');
    setCreateOpen(false);
    setMessage('Recurrence created. Future occurrences are generated by the local scheduler.');
    await refresh();
  }

  async function update(rule: RecurrenceRule, form: HTMLFormElement, confirmOccurrenceOnEditDate = false) {
    if (householdId === undefined) return;
    const formData = new FormData(form);
    const scope = String(formData.get('editScope'));
    const amountMode = scope === 'series' ? String(formData.get('amountMode')) as 'fixed' | 'average' : undefined;
    const amount = amountMode === 'average' ? 0 : Number(formData.get('amount'));
    const occurrenceId = String(formData.get('occurrenceId') ?? '');
    const intervalUnit = String(formData.get('intervalUnit')) as 'day' | 'week' | 'month' | 'year';
    const accountingPeriod = String(formData.get('accountingPeriod') ?? '');
    setBusy(true);
    const transactionChanges = {
      description: String(formData.get('description')),
      amountCents: Math.round(amount * 100),
      ...(amountMode === undefined ? {} : { amountMode }),
      transactionType: 'expense',
      responsibleParty: String(formData.get('responsibleParty')),
    };
    const scheduleChanges = scope === 'series' ? {
      intervalUnit,
      intervalCount: Number(formData.get('intervalCount')),
      ...(intervalUnit === 'month'
        ? { dueDay: Number(formData.get('dueDay')) }
        : { startDate: String(formData.get('startDate')) }),
      endDate: null,
    } : {};
    const response = await fetch(`/api/v1/recurrences/${rule.id}?householdId=${householdId}`, {
      method: 'PATCH',
      headers: { 'content-type': 'application/json', 'idempotency-key': createIdempotencyKey() },
      body: JSON.stringify({
        editScope: scope,
        ...(occurrenceId ? { occurrenceId } : {}),
        ...transactionChanges,
        ...(scope === 'occurrence' && accountingPeriod ? { accountingPeriod } : {}),
        ...scheduleChanges,
        confirmOccurrenceOnEditDate,
      }),
    }).catch(() => undefined);
    setBusy(false);
    if (response?.status === 409 && !confirmOccurrenceOnEditDate) {
      const confirmed = await requestConfirmation({ title: t('Confirm change'), message: t('An occurrence is due today. Confirm that it should remain unchanged while these changes are applied?'), confirmLabel: t('Apply changes'), cancelLabel: t('Cancel'), tone: 'primary' });
      if (confirmed) {
        await update(rule, form, true);
        return;
      }
    }
    if (response === undefined || !response.ok) {
      setMessage('Unable to update this recurrence.');
      return;
    }
    setEditing(undefined);
    setEditScope('');
    setSelectedOccurrenceId('');
    setSelectedAccountingPeriod('');
    setMessage(scope === 'occurrence'
      ? 'Occurrence updated once. Due date unchanged; accounting period saved separately.'
      : 'Series updated. Future incompatible unpaid occurrences were preserved in the audit history as cancelled.');
    await refresh();
  }

  async function toggleStatus(rule: RecurrenceRule) {
    if (householdId === undefined) return;
    setBusy(true);
    const response = await fetch(`/api/v1/recurrences/${rule.id}?householdId=${householdId}`, {
      method: 'PATCH',
      headers: { 'content-type': 'application/json', 'idempotency-key': createIdempotencyKey() },
      body: JSON.stringify({ status: rule.status === 'active' ? 'paused' : 'active' }),
    }).catch(() => undefined);
    setBusy(false);
    setMessage(response?.ok ? `Recurrence ${rule.status === 'active' ? 'paused' : 'resumed'}.` : 'Unable to change recurrence status.');
    await refresh();
  }

  async function deleteRule(rule: RecurrenceRule) {
    if (householdId === undefined) return;
    setBusy(true);
    const response = await fetch(`/api/v1/recurrences/${rule.id}?householdId=${householdId}`, {
      method: 'DELETE',
      headers: { 'idempotency-key': createIdempotencyKey() },
    }).catch(() => undefined);
    setBusy(false);
    if (response === undefined || !response.ok) {
      setMessage('Unable to delete this recurrence.');
      return;
    }
    setRules((current) => current.filter((candidate) => candidate.id !== rule.id));
    setDeletingRule(null);
  }

  return (
    <div className="recurrence-manager">
      {confirmationDialog}
      <section className="account-total recurrence-total" aria-label={t('Scheduled transactions')}>
        <div>
          <div className="account-total-kicker-row"><span className="panel-kicker">{t('Recurrence rules')}</span></div>
          <h2>{t('Scheduled transactions')}</h2>
        </div>
        <p className="account-total-count">{rules.length}</p>
        <div className="account-total-breakdown">
          <span>{t('Active schedules')} <strong>{rules.filter((rule) => rule.status === 'active').length}</strong></span>
          <span>{t('Paused schedules')} <strong>{rules.filter((rule) => rule.status === 'paused').length}</strong></span>
          <span>{t('Stipulated total · active recurrences')} <strong>{formatMoney(activeStipulatedAmountCents, language)}</strong></span>
        </div>
      </section>

      <header className="account-list-heading recurrence-section-heading">
        <h2 id="recurrence-list-title">{t('Recurrence rules')}</h2>
        <div className="account-list-actions"><RefreshButton /><button className="button button-primary" onClick={() => setCreateOpen(true)} type="button">{t('Add recurrence')}</button></div>
      </header>

      <section className="account-card recurrence-list-card" aria-labelledby="recurrence-list-title">
        {!loaded ? <LoadingIndicator label={t('Loading recurrence rules…')} /> : rules.length === 0 ? <div className="empty-state"><span className="empty-mark" aria-hidden="true">＋</span><h3>{t('No recurring transactions configured yet.')}</h3></div> : rules.map((rule) => {
          const historyItems = historyByRuleId[rule.id]?.items ?? [];
          const today = brazilToday();
          const occurrencesById = new Map(rule.editableOccurrences.map((occurrence) => [occurrence.id, occurrence]));
          for (const entry of historyItems) {
            const editable = editableHistoryOccurrence(entry);
            if (editable && !occurrencesById.has(editable.id)) occurrencesById.set(editable.id, editable);
          }
          const availableOccurrences = [...occurrencesById.values()];
          const currentYear = today.slice(0, 4);
          const nextYear = String(Number(currentYear) + 1);
          const currentYearForecasts = availableOccurrences.filter((occurrence) => occurrence.dueDate.startsWith(`${currentYear}-`));
          const nextYearForecasts = availableOccurrences.filter((occurrence) => occurrence.dueDate.startsWith(`${nextYear}-`));
          return (
          <article className="resource-row recurrence-resource-row" key={rule.id}>
            {editing === rule.id ? (
              <form key={`${rule.id}:${editScope}:${selectedOccurrenceId}`} className="resource-form" onSubmit={(event) => { event.preventDefault(); void update(rule, event.currentTarget); }}>
                  <label>{t('Apply changes to')}<select name="editScope" value={editScope} onChange={(event) => setEditScope(event.currentTarget.value)} required>
                  <option value="" disabled>{t('Choose an edit scope')}</option>
                  <option value="occurrence">{t('Only this occurrence')}</option>
                  <option value="series">{t('This occurrence and future eligible occurrences')}</option>
                </select></label>
                {editScope === 'occurrence' && (
                  <>
                      <label>{t('Occurrence')}<select aria-label={t('Occurrence')} name="occurrenceId" required value={selectedOccurrenceId} onChange={(event) => {
                      const occurrenceId = event.currentTarget.value;
                      const occurrence = availableOccurrences.find((candidate) => candidate.id === occurrenceId);
                      setSelectedOccurrenceId(occurrenceId);
                      setSelectedAccountingPeriod(occurrence?.accountingPeriod ?? '');
                    }}>
                      <option value="" disabled>{t('Select a planned or pending occurrence')}</option>
                      {availableOccurrences.map((occurrence) => (
                        <option key={occurrence.id} value={occurrence.id}>
                          {formatOccurrenceDate(occurrence.dueDate, language)} · {t(occurrence.status)}
                        </option>
                      ))}
                    </select></label>
                    <label>{t('Accounting period')}<input name="accountingPeriod" type="month" required value={selectedAccountingPeriod} onChange={(event) => setSelectedAccountingPeriod(event.currentTarget.value)} /></label>
                    <p className="edit-scope-note">{t('This changes only the selected transaction. Its due date stays fixed; its accounting period remains separate and may be adjusted. You can edit this occurrence again whenever needed.')}</p>
                  </>
                )}
                {editScope === 'series' && (
                  <>
                    {availableOccurrences.length > 0 && (
                      <label>{t('Starting occurrence')}<select aria-label={t('Starting occurrence')} name="occurrenceId" defaultValue="">
                        <option value="">{t('All future eligible occurrences')}</option>
                        {availableOccurrences.map((occurrence) => (
                          <option key={occurrence.id} value={occurrence.id}>
                            {formatOccurrenceDate(occurrence.dueDate, language)} · {t(occurrence.status)}
                          </option>
                        ))}
                      </select></label>
                    )}
                    <p className="edit-scope-note">{t('Paid and individually edited occurrences remain unchanged. A selected occurrence becomes the anchor for the updated schedule.')}</p>
                  </>
                )}
                <div className="form-pair">
                  <label>{t('Description')}<input name="description" defaultValue={editScope === 'occurrence' ? availableOccurrences.find((item) => item.id === selectedOccurrenceId)?.description ?? rule.description : rule.description} required /></label>
                  {editScope === 'series' ? <label>{t('Amount behavior')}<select name="amountMode" value={editAmountMode} onChange={(event) => setEditAmountMode(event.currentTarget.value as 'fixed' | 'average')}><option value="fixed">{t('Fixed amount')}</option><option value="average">{t('Variable amount')}</option></select></label> : null}
                </div>
                <div className="form-pair">
                  {editScope === 'occurrence' || editAmountMode === 'fixed' ? <label>{t('Amount (BRL)')}<MoneyInput defaultAmountCents={editScope === 'occurrence' ? availableOccurrences.find((item) => item.id === selectedOccurrenceId)?.amountCents ?? rule.amountCents : rule.amountCents} name="amount" required /></label> : <p className="edit-scope-note">{t('Variable amount uses the average of the previous 3 complete months. Months without a paid bill count as R$ 0,00.')}</p>}
                  {editScope === 'series' ? editIntervalUnit === 'month'
                    ? <label>{t('Due day of month')}<input name="dueDay" type="number" min="1" max="31" step="1" defaultValue={rule.dueDay} required /></label>
                    : <label>{t('Due date')}<input name="startDate" type="date" defaultValue={rule.startDate} required /></label> : null}
                </div>
                <label>{t('Responsible party')}<select name="responsibleParty" defaultValue={editScope === 'occurrence' ? availableOccurrences.find((item) => item.id === selectedOccurrenceId)?.responsibleParty ?? rule.responsibleParty : rule.responsibleParty} required><option value="he">{t('He')}</option><option value="she">{t('She')}</option><option value="shared">{t('Shared')}</option></select></label>
                {editScope === 'series' && (
                  <>
                    <div className="form-pair">
                      <label>{t('Repeat every')}<input name="intervalCount" type="number" min="1" max="365" defaultValue={rule.intervalCount} required /></label>
                      <label>{t('Unit')}<select name="intervalUnit" value={editIntervalUnit} onChange={(event) => setEditIntervalUnit(event.currentTarget.value as typeof editIntervalUnit)}>{units.map((unit) => <option key={unit} value={unit}>{t(unit)}</option>)}</select></label>
                    </div>
                  </>
                )}
                <div className="row-actions"><button aria-busy={busy} className="button button-primary" disabled={busy} type="submit">{busy ? <LoadingIndicator label={t('Saving…')} size="inline" /> : t('Save changes')}</button><button className="text-button" disabled={busy} type="button" onClick={() => { setEditing(undefined); setEditScope(''); }}>{t('Discard')}</button></div>
              </form>
            ) : (
              <>
                <div className="recurrence-rule-summary">
          <div className="resource-row-copy"><strong>{rule.description}</strong><span>{t(rule.transactionType === 'income' ? 'Income' : 'Expense')} · {t(rule.amountMode === 'average' ? 'Variable amount' : 'Fixed amount')} · {formatMoney(rule.amountCents, language)} · {t('every')} {rule.intervalCount} {t(rule.intervalUnit)}{rule.intervalCount > 1 ? t(`${rule.intervalUnit}s`) : ''} · {rule.intervalUnit === 'month' ? `${t('Due day of month')} ${rule.dueDay}` : `${t('Due')} ${formatOccurrenceDate(rule.startDate, language)}`}</span></div>
                  {(currentYearForecasts.length > 0 || nextYearForecasts.length > 0) && <section className="recurrence-year-forecasts" aria-label={t('Upcoming forecasts')}>
                    {currentYearForecasts.length > 0 && <>
                      <h3>{t('This year')} · {currentYear}</h3>
                      <ol>{currentYearForecasts.map((occurrence) => <li key={occurrence.id}><time dateTime={occurrence.dueDate}>{formatOccurrenceDate(occurrence.dueDate, language)}</time><span>{occurrence.description} · {formatMoney(occurrence.amountCents, language)}</span><span className={`status-pill status-${occurrence.status}`}>{t(occurrence.status)}</span></li>)}</ol>
                    </>}
                    {nextYearForecasts.length > 0 && <>
                      <button aria-expanded={expandedNextYearByRuleId[rule.id] === true} className="text-button recurrence-next-year-toggle" type="button" onClick={() => setExpandedNextYearByRuleId((state) => ({ ...state, [rule.id]: state[rule.id] !== true }))}>
                        {t(expandedNextYearByRuleId[rule.id] === true ? 'Hide next year forecasts' : 'Show next year forecasts')} · {nextYear} ({nextYearForecasts.length})
                      </button>
                      {expandedNextYearByRuleId[rule.id] === true && <ol>{nextYearForecasts.map((occurrence) => <li key={occurrence.id}><time dateTime={occurrence.dueDate}>{formatOccurrenceDate(occurrence.dueDate, language)}</time><span>{occurrence.description} · {formatMoney(occurrence.amountCents, language)}</span><span className={`status-pill status-${occurrence.status}`}>{t(occurrence.status)}</span></li>)}</ol>}
                    </>}
                  </section>}
                  <details className="recurrence-history" onToggle={(event) => {
                    if (event.currentTarget.open && event.target === event.currentTarget && historyByRuleId[rule.id] === undefined) void loadHistory(rule.id);
                  }}>
                    <summary>{t('Occurrence history')} <span>{historyByRuleId[rule.id]?.items.length ?? t('View')}</span></summary>
                    {historyByRuleId[rule.id]?.loading && historyByRuleId[rule.id]?.items.length === 0 ? <LoadingIndicator label={t('Loading occurrence history…')} /> : null}
                    {historyByRuleId[rule.id]?.error && <p className="occurrence-history-empty" role="alert">{t('Unable to load occurrence history.')} <button className="text-button" type="button" onClick={() => void loadHistory(rule.id, historyByRuleId[rule.id]?.nextCursor ?? null)}>{t('Try again')}</button></p>}
                    {historyByRuleId[rule.id] !== undefined && !historyByRuleId[rule.id]?.loading && !historyByRuleId[rule.id]?.error && historyByRuleId[rule.id]?.items.length === 0 ? <p className="occurrence-history-empty">{t('No generated occurrences yet.')}</p> : null}
                    {(historyByRuleId[rule.id]?.items.length ?? 0) > 0 && (
                      <ol className="occurrence-history-list">
                        {historyByRuleId[rule.id]?.items.map((occurrence) => (
                          <li className="occurrence-history-item" key={occurrence.id}>
                            <time dateTime={occurrence.occurrenceDate}>{formatOccurrenceDate(occurrence.occurrenceDate, language)}</time>
                            <span className={`status-pill status-${occurrence.status}`}>{t(occurrence.status)}</span>
                            <div className="occurrence-history-copy">
                              <strong>{occurrence.transactionDescription} · {formatMoney(occurrence.amountCents, language)}</strong>
                              <span>{t('Due')} {occurrence.dueDate ? formatOccurrenceDate(occurrence.dueDate, language) : t('unspecified')} · {t('accounting period')} {formatAccountingPeriod(occurrence.accountingPeriod, language)}</span>
                              {occurrence.individuallyEdited && <span className="occurrence-history-note">{t('Edited individually')}{occurrence.individuallyEditedAt ? ` · ${formatHistoryTime(occurrence.individuallyEditedAt, language)}` : ''}</span>}
                              {occurrence.cancellationReasonCode && (
                                <span className="occurrence-history-note">
                                  {occurrence.cancellationReasonCode === 'superseded_by_recurrence_change' ? 'Schedule changed' : occurrence.cancellationReasonCode}
                                  {occurrence.cancelledAt ? ` · ${t('Cancelled')} ${formatHistoryTime(occurrence.cancelledAt, language)}` : ''}
                                  {occurrence.cancelledByUserId ? ` ${t('by a household member')}` : ''}
                                </span>
                              )}
                              {occurrence.isDeleted && <span className="occurrence-history-note">{t('Transaction soft-deleted · history retained')}</span>}
                              {editableHistoryOccurrence(occurrence) !== undefined && (
                                <button className="text-button occurrence-edit-action" type="button" disabled={busy} onClick={() => {
                                  const editable = editableHistoryOccurrence(occurrence);
                                  if (!editable) return;
                                  setEditing(rule.id);
                                  setEditAmountMode(rule.amountMode);
                                  setEditIntervalUnit(rule.intervalUnit);
                                  setEditScope('occurrence');
                                  setSelectedOccurrenceId(occurrence.id);
                                  setSelectedAccountingPeriod(editable.accountingPeriod);
                                }}>{t('Edit this occurrence')}</button>
                              )}
                              <details className="occurrence-audit" onToggle={(event) => {
                                if (event.currentTarget.open && event.target === event.currentTarget && auditByOccurrenceId[occurrence.id] === undefined) void loadAudit(rule.id, occurrence.id);
                              }}>
                                  <summary>{t('Audit trail')} {auditByOccurrenceId[occurrence.id] ? `(${auditByOccurrenceId[occurrence.id]?.items.length ?? 0})` : ''}</summary>
                                  {occurrence.previousRuleSnapshot && <p className="occurrence-audit-snapshot">{describePreviousSchedule(occurrence.previousRuleSnapshot)}</p>}
                                  {auditByOccurrenceId[occurrence.id]?.loading && auditByOccurrenceId[occurrence.id]?.items.length === 0 ? <LoadingIndicator label={t('Loading audit events…')} /> : null}
                                  {auditByOccurrenceId[occurrence.id]?.error && <p role="alert">{t('Unable to load audit events.')} <button className="text-button" type="button" onClick={() => void loadAudit(rule.id, occurrence.id, auditByOccurrenceId[occurrence.id]?.nextCursor ?? null)}>{t('Try again')}</button></p>}
                                  {auditByOccurrenceId[occurrence.id]?.items.length === 0 && !auditByOccurrenceId[occurrence.id]?.loading && !auditByOccurrenceId[occurrence.id]?.error ? <p>{t('No audit events recorded.')}</p> : null}
                                  <ul>
                                    {auditByOccurrenceId[occurrence.id]?.items.map((event) => (
                                      <li key={event.id}>
                                        <strong>{formatAuditAction(event.entityType, event.action, t)}</strong>
                                        <span>{formatHistoryTime(event.createdAt, language)} · {event.actorUserId ? `${t('Member')} …${event.actorUserId.slice(-4)}` : t('System')}</span>
                                        {auditChangeSummaries(event, language, t).map((change) => <span className="occurrence-audit-change" key={change}>{change}</span>)}
                                      </li>
                                    ))}
                                  </ul>
                                  {auditByOccurrenceId[occurrence.id]?.nextCursor && <button className="text-button" type="button" disabled={auditByOccurrenceId[occurrence.id]?.loading} onClick={() => void loadAudit(rule.id, occurrence.id, auditByOccurrenceId[occurrence.id]?.nextCursor ?? null)}>{auditByOccurrenceId[occurrence.id]?.loading ? <LoadingIndicator label={t('Loading more…')} size="inline" /> : t('Load more audit events')}</button>}
                                </details>
                            </div>
                          </li>
                        ))}
                      </ol>
                    )}
                    {historyByRuleId[rule.id]?.nextCursor !== null && historyByRuleId[rule.id]?.nextCursor !== undefined && (
                      <button className="text-button occurrence-history-more" disabled={historyByRuleId[rule.id]?.loading} type="button" onClick={() => void loadHistory(rule.id, historyByRuleId[rule.id]?.nextCursor ?? null)}>
                        {historyByRuleId[rule.id]?.loading ? <LoadingIndicator label={t('Loading more…')} size="inline" /> : t('Load more occurrences')}
                      </button>
                    )}
                  </details>
                </div>
                <div className="account-entry-controls recurrence-row-actions"><span className={`status-pill status-${rule.status}`}>{t(rule.status)}</span><button className="button button-secondary" disabled={busy} type="button" onClick={() => { setEditing(rule.id); setEditAmountMode(rule.amountMode); setEditIntervalUnit(rule.intervalUnit); setEditScope(''); setSelectedOccurrenceId(''); setSelectedAccountingPeriod(''); }}>{t('Edit future')}</button><ActionMenu><button aria-busy={busy} className="button button-secondary" disabled={busy} type="button" onClick={() => void toggleStatus(rule)}>{busy ? <LoadingIndicator label={t('Saving…')} size="inline" /> : rule.status === 'active' ? t('Pause') : t('Resume')}</button><button className="button button-danger" disabled={busy} type="button" onClick={() => setDeletingRule(rule)}>{t('Delete recurrence')}</button></ActionMenu></div>
              </>
            )}
          </article>
          );
        })}
        {message && <p className="form-message" role="status">{t(message)}</p>}
      </section>
      {createOpen ? <AppDialog onClose={() => setCreateOpen(false)} title={t('New recurring transaction')} titleId="recurrence-form-title">
        <p className="app-modal-copy">{t('Recurring bills are created as expenses. For monthly bills, choose the day of the month; short months use their last day.')}</p>
        <form className="resource-form" onSubmit={(event) => void submit(event)}>
          <div className="form-pair">
            <label>{t('Description')}<input name="description" maxLength={500} required /></label>
            <label>{t('Amount behavior')}<select name="amountMode" value={createAmountMode} onChange={(event) => setCreateAmountMode(event.currentTarget.value as 'fixed' | 'average')}><option value="fixed">{t('Fixed amount')}</option><option value="average">{t('Variable amount')}</option></select></label>
          </div>
          <div className="form-pair">
            {createAmountMode === 'fixed' ? <label>{t('Amount (BRL)')}<MoneyInput name="amount" required /></label> : <p className="edit-scope-note">{t('Variable amount uses the average of the previous 3 complete months. Months without a paid bill count as R$ 0,00.')}</p>}
          {createIntervalUnit === 'month'
            ? <label>{t('Due day of month')}<input name="dueDay" type="number" min="1" max="31" step="1" required /></label>
            : <label>{t('Due date')}<input name="startDate" type="date" required /></label>}
          </div>
          <label>{t('Responsible party')}<select name="responsibleParty" defaultValue="" required><option value="" disabled>{t('Select a party')}</option><option value="he">{t('He')}</option><option value="she">{t('She')}</option><option value="shared">{t('Shared')}</option></select></label>
          <div className="form-pair">
            <label>{t('Repeat every')}<input name="intervalCount" type="number" min="1" max="365" defaultValue="1" required /></label>
            <label>{t('Unit')}<select name="intervalUnit" value={createIntervalUnit} onChange={(event) => setCreateIntervalUnit(event.currentTarget.value as typeof createIntervalUnit)}>{units.map((unit) => <option key={unit} value={unit}>{t(unit)}</option>)}</select></label>
          </div>
          <button aria-busy={busy} className="button button-primary" disabled={busy} type="submit">{busy ? <LoadingIndicator label={t('Saving…')} size="inline" /> : t('Create recurrence')}</button>
        </form>
      </AppDialog> : null}
      {deletingRule ? <AppDialog onClose={() => { if (!busy) setDeletingRule(null); }} title={t('Delete recurrence?')}>
        <p className="app-modal-copy">{t('This stops the rule from generating new transactions. Existing transactions and their history will be kept.')}</p>
        <p className="app-modal-copy"><strong>{deletingRule.description}</strong></p>
        {message === 'Unable to delete this recurrence.' ? <p className="form-error" role="alert">{t(message)}</p> : null}
        <div className="resource-actions">
          <button className="button button-danger" disabled={busy} onClick={() => void deleteRule(deletingRule)} type="button">{busy ? <LoadingIndicator label={t('Deleting…')} size="inline" /> : t('Confirm deletion')}</button>
          <button className="button button-secondary" disabled={busy} onClick={() => setDeletingRule(null)} type="button">{t('Cancel')}</button>
        </div>
      </AppDialog> : null}
    </div>
  );
}
