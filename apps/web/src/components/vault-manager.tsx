'use client';

import { useCallback, useEffect, useState, type FormEvent } from 'react';

import { createIdempotencyKey } from '../lib/idempotency-key';
import { LoadingIndicator } from './loading-indicator';
import { useLanguage } from './language-provider';
import { formatCurrency } from '../lib/language';
import { AppDialog } from './app-dialog';
import { ActionMenu } from './action-menu';
import { MoneyInput } from './money-input';
import { RefreshButton, useRegisterRefreshHandler } from './app-shell';

interface Account {
  readonly id: string;
  readonly name: string;
  readonly active: boolean;
}

interface VaultMovement {
  readonly id: string;
  readonly description: string;
  readonly direction: 'contribution' | 'withdrawal';
  readonly amountCents: number;
  readonly movementDate: string;
  readonly status: 'planned' | 'completed' | 'cancelled' | 'reversed';
  readonly accountId: string | null;
  readonly accountName: string | null;
  readonly accountImpactCents: number;
  readonly reversalReason: string | null;
}

interface AuditEvent {
  readonly id: string;
  readonly action: string;
  readonly created_at: string;
  readonly previous_state: unknown;
  readonly subsequent_state: unknown;
}

interface VaultResponse {
  readonly balanceCents: number;
  readonly items: readonly VaultMovement[];
  readonly nextCursor: { readonly createdAt: string; readonly id: string } | null;
}

function todayInBrazil(): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo' }).format(new Date());
}

function parseCents(value: string): number | undefined {
  if (!/^\d+(?:\.\d{1,2})?$/.test(value.trim())) return undefined;
  const [whole, fraction = ''] = value.trim().split('.');
  const cents = Number(whole) * 100 + Number(fraction.padEnd(2, '0'));
  return Number.isSafeInteger(cents) && cents > 0 ? cents : undefined;
}

function auditSummary(event: AuditEvent): string {
  const state = event.subsequent_state as { status?: string; reversal_reason?: string } | null;
  return state?.reversal_reason ? `${state.status ?? event.action.toLowerCase()}: ${state.reversal_reason}` : state?.status ?? event.action.toLowerCase();
}

export function VaultManager({ householdId }: { readonly householdId: string }) {
  const { language, t } = useLanguage();
  const [accounts, setAccounts] = useState<readonly Account[]>([]);
  const [items, setItems] = useState<readonly VaultMovement[]>([]);
  const [balanceCents, setBalanceCents] = useState(0);
  const [nextMovementCursor, setNextMovementCursor] = useState<VaultResponse['nextCursor']>(null);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [auditByMovement, setAuditByMovement] = useState<Readonly<Record<string, readonly AuditEvent[]>>>({});
  const [auditCursorByMovement, setAuditCursorByMovement] = useState<Readonly<Record<string, { readonly createdAt: string; readonly id: string } | null>>>({});
  const [auditLoadingId, setAuditLoadingId] = useState<string | null>(null);
  const [actionMovementId, setActionMovementId] = useState<string | null>(null);
  const [movementDialogOpen, setMovementDialogOpen] = useState(false);
  const [editingMovement, setEditingMovement] = useState<VaultMovement | null>(null);
  const [removalMovement, setRemovalMovement] = useState<VaultMovement | null>(null);
  const closeMovementDialog = useCallback(() => {
    setMovementDialogOpen(false);
    setEditingMovement(null);
  }, []);

  const load = useCallback(async (append = false, cursor?: VaultResponse['nextCursor']) => {
    setLoading(true);
    try {
      const query = new URLSearchParams({ householdId, limit: '50' });
      if (append && cursor !== null && cursor !== undefined) {
        query.set('cursorCreatedAt', cursor.createdAt);
        query.set('cursorId', cursor.id);
      }
      const [vaultResponse, accountsResponse] = await Promise.all([
        fetch(`/api/v1/vault?${query.toString()}`, { cache: 'no-store' }),
        fetch(`/api/v1/accounts?householdId=${encodeURIComponent(householdId)}&limit=100`, { cache: 'no-store' }),
      ]);
      if (!vaultResponse.ok || !accountsResponse.ok) throw new Error('The Vault could not be loaded. Check access and try again.');
      const vault = await vaultResponse.json() as VaultResponse;
      setItems((current) => {
        if (!append) return vault.items;
        const existing = new Set(current.map((movement) => movement.id));
        return [...current, ...vault.items.filter((movement) => !existing.has(movement.id))];
      });
      setBalanceCents(vault.balanceCents);
      setNextMovementCursor(vault.nextCursor);
      setAccounts((await accountsResponse.json() as readonly Account[]).filter((account) => account.active));
      setError(null);
    } catch (cause: unknown) {
      setError(cause instanceof Error ? cause.message : 'The Vault could not be loaded. Check your connection and try again.');
    } finally {
      setLoading(false);
    }
  }, [householdId]);

  useRegisterRefreshHandler(load);
  useEffect(() => { void load(); }, [load]);

  async function submitMovement(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const formElement = event.currentTarget;
    setError(null);
    setMessage(null);
    const form = new FormData(event.currentTarget);
    const amountCents = parseCents(String(form.get('amount') ?? ''));
    if (amountCents === undefined) {
      setError('Enter an amount greater than zero with no more than two decimal places.');
      return;
    }
    const status = String(form.get('status')) as 'planned' | 'completed';
    const accountId = String(form.get('accountId') ?? '') || null;
    if (status === 'completed' && accountId === null) {
      setError('Choose the financial account used for this completed movement.');
      return;
    }
    setBusy(true);
    try {
      const payload = { householdId, description: String(form.get('description') ?? '').trim(),
        direction: form.get('direction'), amountCents, movementDate: form.get('movementDate'), accountId,
        ...(editingMovement === null ? { status } : {}) };
      const response = await fetch(editingMovement === null ? '/api/v1/vault' : `/api/v1/vault/movements/${editingMovement.id}`, {
        method: editingMovement === null ? 'POST' : 'PATCH',
        headers: { 'content-type': 'application/json', 'idempotency-key': createIdempotencyKey() },
        body: JSON.stringify(payload),
      });
      if (!response.ok) throw new Error(response.status === 400 ? 'Check the movement details and account.' : response.status === 409 ? 'This movement has already changed and cannot be edited.' : 'The Vault movement could not be saved.');
      formElement.reset();
      setMessage(editingMovement === null ? 'Vault movement saved.' : 'Vault movement updated.');
      setMovementDialogOpen(false);
      setEditingMovement(null);
      await load();
    } catch (cause: unknown) {
      setError(cause instanceof Error ? cause.message : 'The Vault movement could not be saved. Check your connection and try again.');
    } finally {
      setBusy(false);
    }
  }

  async function runAction(movement: VaultMovement, action: 'complete' | 'cancel' | 'reverse', accountId?: string, reason?: string) {
    setError(null);
    setMessage(null);
    setBusy(true);
    const method = action === 'cancel' ? 'cancel' : action === 'reverse' ? 'reverse' : 'complete';
    const payload = action === 'complete' ? { householdId, accountId } : action === 'reverse' ? { householdId, reason } : undefined;
    try {
      const response = await fetch(`/api/v1/vault/movements/${movement.id}/${method}${action === 'cancel' ? `?householdId=${encodeURIComponent(householdId)}` : ''}`, {
        method: 'POST', headers: { 'idempotency-key': createIdempotencyKey(), ...(payload === undefined ? {} : { 'content-type': 'application/json' }) },
        ...(payload === undefined ? {} : { body: JSON.stringify(payload) }),
      });
      if (!response.ok) throw new Error(response.status === 409 ? 'This movement has already changed and cannot use that action.' : 'The movement could not be updated.');
      setActionMovementId(null);
      setMessage(action === 'complete' ? 'Vault movement completed.' : action === 'cancel' ? 'Planned movement cancelled.' : 'Vault movement reversed.');
      await load();
    } catch (cause: unknown) {
      setError(cause instanceof Error ? cause.message : 'The movement could not be updated. Check your connection and try again.');
    } finally {
      setBusy(false);
    }
  }

  async function permanentlyRemoveMovement() {
    if (removalMovement === null) return;
    const movement = removalMovement;
    setError(null);
    setBusy(true);
    try {
      const response = await fetch(`/api/v1/vault/movements/${movement.id}/remove`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'idempotency-key': createIdempotencyKey() },
        body: JSON.stringify({ householdId }),
      });
      if (!response.ok) throw new Error(response.status === 409 ? 'A closed month must be reopened before this reserve movement can be removed.' : 'The reserve movement could not be removed.');
      setRemovalMovement(null);
      setMessage('Reserve movement removed permanently.');
      await load();
    } catch (cause: unknown) {
      setError(cause instanceof Error ? cause.message : 'The reserve movement could not be removed. Check your connection and try again.');
    } finally {
      setBusy(false);
    }
  }

  async function loadAudit(movement: VaultMovement, append = false) {
    if (!append && auditByMovement[movement.id] !== undefined) return;
    const cursor = append ? auditCursorByMovement[movement.id] : null;
    if (append && cursor === null) return;
    setAuditLoadingId(movement.id);
    const query = new URLSearchParams({ householdId, limit: '20' });
    if (cursor !== null && cursor !== undefined) {
      query.set('cursorCreatedAt', cursor.createdAt);
      query.set('cursorId', cursor.id);
    }
    const response = await fetch(`/api/v1/vault/movements/${movement.id}/audit?${query.toString()}`, { cache: 'no-store' }).catch(() => undefined);
    if (response === undefined || !response.ok) {
      setError('Audit history could not be loaded. Try again.');
      setAuditLoadingId(null);
      return;
    }
    const body = await response.json() as { readonly items: readonly AuditEvent[]; readonly nextCursor: { readonly createdAt: string; readonly id: string } | null };
    setAuditByMovement((current) => {
      const prior = current[movement.id] ?? [];
      const ids = new Set(prior.map((entry) => entry.id));
      return { ...current, [movement.id]: append ? [...prior, ...body.items.filter((entry) => !ids.has(entry.id))] : body.items };
    });
    setAuditCursorByMovement((current) => ({ ...current, [movement.id]: body.nextCursor }));
    setAuditLoadingId(null);
  }

  return (
    <section className="vault-manager" aria-label={t('Vault ledger')}>
      <section className="vault-balance" aria-labelledby="vault-balance-title">
        <div>
          <div className="vault-balance-heading">
            <span className="vault-summary-help"><button aria-describedby="vault-balance-help" aria-label={t('About reserve balance')} type="button">?</button><span className="vault-summary-tooltip" id="vault-balance-help" role="tooltip">{t('This ledger does not calculate full account balances. Each completed movement shows its impact on the linked account.')}</span></span>
            <p className="panel-kicker">{t('Household reserve')}</p>
          </div>
          <h2 id="vault-balance-title">{t('Vault balance')}</h2><p>{t('Contributions minus withdrawals')}</p>
        </div>
        <strong>{formatCurrency(balanceCents, language)}</strong>
      </section>

      <header className="vault-section-heading">
        <h2 id="vault-history-title">{t('Movement history')}</h2>
        <div className="account-list-actions"><RefreshButton disabled={loading} /><button aria-label={t('Add a movement')} className="button button-primary" onClick={() => { setError(null); setMessage(null); setEditingMovement(null); setMovementDialogOpen(true); }} type="button">{t('Add a movement')}</button></div>
      </header>
      {loading ? <LoadingIndicator label={t('Loading Vault history…')} size="section" /> : null}
      {items.length > 0 ? <section className="resource-list vault-history" aria-labelledby="vault-history-title">
            <ul>{items.map((movement) => (
              <li className="vault-movement" key={movement.id}>
                <div className="vault-movement-main">
                  <div className="resource-row-copy"><strong>{movement.description}</strong><span>{t(movement.direction === 'contribution' ? 'Contribution' : 'Withdrawal')} · {movement.movementDate}{movement.accountName === null ? '' : ` · ${movement.accountName}`}</span></div>
                  <div className="vault-movement-values"><strong>{formatCurrency(movement.amountCents, language)}</strong><span className={`status-pill status-${movement.status}`}>{t(movement.status)}</span></div>
                </div>
                <div className="vault-movement-footer">
                  <span>{t('Linked account impact')}: <strong className={movement.accountImpactCents < 0 ? 'vault-negative' : ''}>{formatCurrency(movement.accountImpactCents, language)}</strong></span>
                  {movement.reversalReason === null ? null : <span>{t('Reversal reason')}: {movement.reversalReason}</span>}
                  <div className="row-actions">
                    {movement.status === 'planned' || movement.status === 'completed' ? <button className="button button-secondary" disabled={busy} onClick={() => { setError(null); setMessage(null); setEditingMovement(movement); setMovementDialogOpen(true); }} type="button">{t('Edit')}</button> : null}
                    {movement.status === 'planned' ? <button className="button button-primary" onClick={() => setActionMovementId(actionMovementId === movement.id ? null : movement.id)} type="button">{t('Complete')}</button> : null}
                    {movement.status === 'completed' ? <button className="button button-secondary" onClick={() => setActionMovementId(actionMovementId === movement.id ? null : movement.id)} type="button">{t('Reverse')}</button> : null}
                    <ActionMenu>
                      {movement.status === 'planned' ? <button className="button button-secondary" disabled={busy} onClick={() => void runAction(movement, 'cancel')} type="button">{t('Cancel')}</button> : null}
                      <button className="button button-danger" disabled={busy} onClick={() => { setError(null); setRemovalMovement(movement); }} type="button">{t('Remove permanently')}</button>
                      <details className="vault-audit" onToggle={(event) => { if (event.currentTarget.open) void loadAudit(movement); }}><summary>{t('Audit')}</summary><ul>{(auditByMovement[movement.id] ?? []).map((entry) => <li key={entry.id}><strong>{t(entry.action.toLowerCase())}</strong> · {t(auditSummary(entry))} <time>{new Date(entry.created_at).toLocaleString(language === 'pt-BR' ? 'pt-BR' : 'en-US')}</time></li>)}</ul>{auditCursorByMovement[movement.id] == null ? null : <button className="text-button" disabled={auditLoadingId === movement.id} onClick={() => void loadAudit(movement, true)} type="button">{auditLoadingId === movement.id ? t('Loading…') : t('Load more events')}</button>}</details>
                    </ActionMenu>
                  </div>
                </div>
                {actionMovementId === movement.id && movement.status === 'planned' ? <form className="vault-action-form" onSubmit={(event) => { event.preventDefault(); const accountId = String(new FormData(event.currentTarget).get('accountId') ?? ''); if (accountId) void runAction(movement, 'complete', accountId); }}><label>{t('Financial account')}<select name="accountId" required defaultValue=""><option value="">{t('Choose an account')}</option>{accounts.map((account) => <option key={account.id} value={account.id}>{account.name}</option>)}</select></label><button className="button button-secondary" disabled={busy} type="submit">{t('Mark completed')}</button></form> : null}
                {actionMovementId === movement.id && movement.status === 'completed' ? <form className="vault-action-form" onSubmit={(event) => { event.preventDefault(); const reason = String(new FormData(event.currentTarget).get('reason') ?? '').trim(); if (reason) void runAction(movement, 'reverse', undefined, reason); }}><label>{t('Reason for reversal')}<input maxLength={240} name="reason" required /></label><button className="button button-secondary" disabled={busy} type="submit">{t('Confirm reversal')}</button></form> : null}
              </li>
            ))}</ul>{nextMovementCursor === null ? null : <button className="text-button occurrence-history-more" disabled={loading} onClick={() => void load(true, nextMovementCursor)} type="button">{t('Load more movements')}</button>}
      </section> : null}
      {error === null ? null : <p className="form-error" role="alert">{t(error)}</p>}
      {message === null ? null : <p className="form-success" role="status">{t(message)}</p>}
      {movementDialogOpen ? <AppDialog onClose={closeMovementDialog} title={t(editingMovement === null ? 'Add a movement' : 'Edit reserve movement')}>
        <p className="app-modal-copy">{t(editingMovement === null ? 'Record a contribution or withdrawal from the reserve.' : 'Update the reserve movement details. Changes to completed movements are recorded in audit history.')}</p>
        <form className="resource-form" key={editingMovement?.id ?? 'new-vault-movement'} onSubmit={(event) => void submitMovement(event)}>
            <label>{t('Description')}<input autoComplete="off" defaultValue={editingMovement?.description} maxLength={160} name="description" required /></label>
            <div className="form-pair">
              <label>{t('Direction')}<select defaultValue={editingMovement?.direction ?? 'contribution'} name="direction"><option value="contribution">{t('Contribution')}</option><option value="withdrawal">{t('Withdrawal')}</option></select></label>
              <label>{t('Amount (BRL)')}<MoneyInput {...(editingMovement === null ? {} : { defaultAmountCents: editingMovement.amountCents })} name="amount" required /></label>
            </div>
            <div className="form-pair">
              <label>{t('Movement date')}<input defaultValue={editingMovement?.movementDate ?? todayInBrazil()} name="movementDate" type="date" required /></label>
              {editingMovement === null ? <label>{t('Status')}<select name="status"><option value="planned">{t('Planned')}</option><option value="completed">{t('Completed')}</option></select></label> : <label>{t('Status')}<input readOnly value={t(editingMovement.status)} /></label>}
            </div>
            <label>{t('Financial account')} <span className="optional-label">{t(editingMovement?.status === 'completed' || editingMovement === null ? '(required when completed)' : '(optional)')}</span><select defaultValue={editingMovement?.accountId ?? ''} name="accountId" required={editingMovement?.status === 'completed'}><option value="">{t('Choose an account')}</option>{accounts.map((account) => <option key={account.id} value={account.id}>{account.name}</option>)}</select></label>
            <button aria-busy={busy} className="button button-primary" disabled={busy} type="submit">{busy ? t('Saving…') : t(editingMovement === null ? 'Save movement' : 'Save movement changes')}</button>
          </form>
      </AppDialog> : null}
      {removalMovement ? <AppDialog onClose={() => { if (!busy) setRemovalMovement(null); }} title={t('Remove reserve movement?')}><p className="app-modal-copy">{t('This permanently deletes the reserve movement, its audit history, and all linked account postings. The related account balance will change accordingly.')}</p>{error ? <p className="form-error" role="alert">{t(error)}</p> : null}<div className="resource-actions"><button className="button button-danger" disabled={busy} onClick={() => void permanentlyRemoveMovement()} type="button">{busy ? t('Removing…') : t('Confirm permanent removal')}</button><button className="button button-secondary" disabled={busy} onClick={() => { setError(null); setRemovalMovement(null); }} type="button">{t('Keep record')}</button></div></AppDialog> : null}
    </section>
  );
}
