'use client';

import { useState } from 'react';

import { useLanguage } from './language-provider';
import { formatCurrency } from '../lib/language';

interface AuditEvent {
  readonly id: string;
  readonly action: string;
  readonly createdAt: string;
  readonly previousState: Record<string, unknown> | null;
  readonly subsequentState: Record<string, unknown> | null;
  readonly actorUserId?: string | null;
}

interface AuditPage {
  readonly items: readonly AuditEvent[];
  readonly nextCursor: { readonly createdAt: string; readonly id: string } | null;
}

export function AccountTransferAudit({ householdId, transferId, accounts = [] }: { readonly householdId: string; readonly transferId: string; readonly accounts?: readonly { readonly id: string; readonly name: string }[] }) {
  const { language, t } = useLanguage();
  const [events, setEvents] = useState<readonly AuditEvent[]>([]);
  const [cursor, setCursor] = useState<AuditPage['nextCursor']>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(false);
  const [loaded, setLoaded] = useState(false);

  async function loadAudit(append = false) {
    if (!append && loaded) return;
    setLoading(true);
    setError(false);
    const query = new URLSearchParams({ householdId, limit: '20' });
    if (append && cursor) {
      query.set('cursorCreatedAt', cursor.createdAt);
      query.set('cursorId', cursor.id);
    }
    const response = await fetch(`/api/v1/account-transfers/${transferId}/audit?${query.toString()}`, { cache: 'no-store' }).catch(() => undefined);
    if (!response?.ok) {
      setError(true);
      setLoading(false);
      return;
    }
    const page = await response.json() as AuditPage;
    setEvents((current) => append ? [...current, ...page.items.filter((event) => !current.some((item) => item.id === event.id))] : page.items);
    setCursor(page.nextCursor);
    setLoaded(true);
    setLoading(false);
  }

  function auditDetails(event: AuditEvent): readonly string[] {
    const before = event.previousState;
    const after = event.subsequentState;
    const fields: ReadonlyArray<readonly [string, string]> = [
      ['description', 'Description'], ['kind', 'Transfer type'], ['amount_cents', 'Amount'],
      ['effective_date', 'Effective date'], ['competence', 'Competence'],
      ['source_account_id', 'Source account'], ['destination_account_id', 'Destination account'],
      ['status', 'Status'], ['reversal_reason', 'Reason'],
    ];
    const display = (key: string, value: unknown) => {
      if (key === 'amount_cents' && typeof value === 'number') return formatCurrency(value, language);
      if (key === 'kind') return t(value === 'card_payment' ? 'Credit card bill payment' : 'Between asset accounts');
      if (key === 'status') return t(String(value ?? 'None'));
      if ((key === 'source_account_id' || key === 'destination_account_id') && typeof value === 'string') {
        return accounts.find((account) => account.id === value)?.name ?? `${t('Account')} …${value.slice(-4)}`;
      }
      if (typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value)) {
        return new Date(`${value}T00:00:00.000Z`).toLocaleDateString(language === 'pt-BR' ? 'pt-BR' : 'en-US', { dateStyle: 'medium', timeZone: 'UTC' });
      }
      return String(value ?? t('None'));
    };
    return fields.flatMap(([key, label]) => {
      if (after === null || !(key in after)) return [];
      if (before === null) return [`${t(label)}: ${display(key, after[key])}`];
      if (!(key in before) || before[key] === after[key]) return [];
      return [`${t(label)}: ${display(key, before[key])} → ${display(key, after[key])}`];
    });
  }

  return <details className="installment-audit account-transfer-audit" onToggle={(event) => { if (event.currentTarget.open) void loadAudit(); }}>
    <summary>{t('Audit trail')}{events.length > 0 ? ` (${events.length})` : ''}</summary>
    {error ? <p className="form-error" role="alert">{t('Unable to load audit events.')}</p> : null}
    {loading && events.length === 0 ? <p>{t('Loading audit events…')}</p> : null}
    {!loading && loaded && events.length === 0 && !error ? <p>{t('No audit events recorded.')}</p> : null}
    {events.length > 0 ? <ol>{events.map((entry) => <li key={entry.id}>
      <strong>{t('Transfer')} · {t(entry.action.toLowerCase() === 'update' ? 'Updated' : 'Created')}</strong>
      <span>{new Date(entry.createdAt).toLocaleString(language === 'pt-BR' ? 'pt-BR' : 'en-US')} · {entry.actorUserId ? `${t('Member')} …${entry.actorUserId.slice(-4)}` : t('System')}</span>
      {auditDetails(entry).map((change) => <span className="occurrence-audit-change" key={change}>{change}</span>)}
    </li>)}</ol> : null}
    {cursor ? <button className="text-button" disabled={loading} onClick={() => void loadAudit(true)} type="button">{loading ? t('Loading events…') : t('Load more audit events')}</button> : null}
    {error ? <button className="text-button" disabled={loading} onClick={() => void loadAudit()} type="button">{t('Try again')}</button> : null}
  </details>;
}
