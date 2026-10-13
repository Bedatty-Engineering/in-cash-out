'use client';

import { useCallback, useEffect, useState, type FormEvent } from 'react';

import { createIdempotencyKey } from '../lib/idempotency-key';
import { formatCurrency } from '../lib/language';
import { AppDialog } from './app-dialog';
import { useLanguage } from './language-provider';
import { MoneyInput } from './money-input';
import { useRegisterRefreshHandler } from './app-shell';

interface Account { readonly id: string; readonly name: string; readonly active: boolean; readonly balanceClass: 'asset' | 'credit_card_liability' | null; readonly opening: { readonly asOfDate: string } | null }
interface Transfer { readonly id: string; readonly kind: 'asset_transfer' | 'card_payment'; readonly description: string; readonly amountCents: number; readonly status: 'planned' | 'pending' | 'paid' | 'cancelled'; readonly effectiveDate: string; readonly sourceAccountId: string | null; readonly destinationAccountId: string | null }

function todayInBrazil(): string { return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo' }).format(new Date()); }
export function AccountTransferManager({ householdId, accounts, dialogOpen, onDialogOpenChange, onSaved, showNewButton = true, showHistory = true }: { readonly householdId: string; readonly accounts: readonly Account[]; readonly dialogOpen?: boolean; readonly onDialogOpenChange?: (open: boolean) => void; readonly onSaved?: () => void; readonly showNewButton?: boolean; readonly showHistory?: boolean }) {
  const { t, language } = useLanguage();
  const [items, setItems] = useState<readonly Transfer[]>([]);
  const [hasMore, setHasMore] = useState(false);
  const [kind, setKind] = useState<'asset_transfer' | 'card_payment'>('asset_transfer');
  const [status, setStatus] = useState<'planned' | 'pending' | 'paid'>('paid');
  const [description, setDescription] = useState('');
  const [amountCents, setAmountCents] = useState<number>();
  const [effectiveDate, setEffectiveDate] = useState(todayInBrazil);
  const [sourceAccountId, setSourceAccountId] = useState('');
  const [destinationAccountId, setDestinationAccountId] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [localDialogOpen, setLocalDialogOpen] = useState(false);
  const isDialogOpen = dialogOpen ?? localDialogOpen;
  function setDialogOpen(open: boolean) {
    if (onDialogOpenChange) onDialogOpenChange(open);
    else setLocalDialogOpen(open);
  }
  const eligibleSources = accounts.filter((account) => account.active && account.opening && account.balanceClass === 'asset');
  const eligibleDestinations = accounts.filter((account) => account.active && account.opening && account.balanceClass === (kind === 'card_payment' ? 'credit_card_liability' : 'asset') && account.id !== sourceAccountId);

  const load = useCallback(async () => {
    if (!showHistory) return;
    const response = await fetch(`/api/v1/account-transfers?householdId=${encodeURIComponent(householdId)}&limit=50`, { cache: 'no-store' }).catch(() => undefined);
    if (!response?.ok) { setError(t('Transfers could not be loaded. Try again.')); return; }
    const rows = await response.json() as readonly Transfer[];
    setItems(rows); setHasMore(rows.length === 50);
  }, [householdId, showHistory, t]);
  useRegisterRefreshHandler(load);
  useEffect(() => { void load(); }, [load]);

  async function loadMore() {
    const response = await fetch(`/api/v1/account-transfers?householdId=${encodeURIComponent(householdId)}&limit=50&offset=${items.length}`, { cache: 'no-store' }).catch(() => undefined);
    if (!response?.ok) { setError(t('Transfers could not be loaded. Try again.')); return; }
    const rows = await response.json() as readonly Transfer[];
    setItems((current) => [...current, ...rows]); setHasMore(rows.length === 50);
  }

  async function create(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const formElement = event.currentTarget;
    if (!amountCents || !description.trim() || !effectiveDate || (status === 'paid' && (!sourceAccountId || !destinationAccountId)) || (sourceAccountId && sourceAccountId === destinationAccountId)) {
      setError(t('Check the transfer details and paired accounts.')); return;
    }
    setBusy(true); setError(null);
    const response = await fetch('/api/v1/account-transfers', {
      method: 'POST', headers: { 'content-type': 'application/json', 'idempotency-key': createIdempotencyKey() },
      body: JSON.stringify({ householdId, kind, status, description: description.trim(), amountCents,
        competence: `${effectiveDate.slice(0, 7)}-01`, effectiveDate,
        ...(sourceAccountId ? { sourceAccountId } : {}), ...(destinationAccountId ? { destinationAccountId } : {}) }),
    }).catch(() => undefined);
    setBusy(false);
    if (!response?.ok) { setError(t('The transfer could not be saved.')); return; }
    formElement.reset(); setDescription(''); setAmountCents(undefined); setKind('asset_transfer'); setStatus('paid'); setEffectiveDate(todayInBrazil()); setSourceAccountId(''); setDestinationAccountId(''); setDialogOpen(false); await load(); onSaved?.();
  }

  async function act(item: Transfer, action: 'settle' | 'reverse') {
    const reason = action === 'reverse' ? window.prompt(t('Reason for reversal')) : null;
    if (action === 'reverse' && !reason?.trim()) return;
    const settlingSource = item.sourceAccountId ?? sourceAccountId;
    const settlingDestination = item.destinationAccountId ?? destinationAccountId;
    if (action === 'settle' && (!settlingSource || !settlingDestination || settlingSource === settlingDestination)) { setError(t('Select both accounts before settlement.')); return; }
    setBusy(true); setError(null);
    const response = await fetch(`/api/v1/account-transfers/${item.id}/${action}?householdId=${encodeURIComponent(householdId)}`, {
      method: 'POST', headers: { 'content-type': 'application/json', 'idempotency-key': createIdempotencyKey() },
      body: JSON.stringify(action === 'reverse' ? { reason: reason!.trim() } : {
        effectiveDate, sourceAccountId: settlingSource, destinationAccountId: settlingDestination,
      }),
    }).catch(() => undefined);
    setBusy(false);
    if (!response?.ok) { setError(t('The transfer could not be updated.')); return; }
    await load();
  }

  return <>
    {showNewButton ? <div className="account-transfer-launcher"><button aria-label={t('New transfer')} className="button button-primary" onClick={() => { setError(null); setDialogOpen(true); }} type="button">{t('New transfer')}</button></div> : null}
    {showHistory && items.length > 0 ? <section className="account-transfer-history" aria-labelledby="account-transfers-title">
      <h2 id="account-transfers-title">{t('Recent transfers')}</h2>
      {error && !isDialogOpen ? <p className="form-error" role="alert">{error}</p> : null}
      <ul>{items.map((item) => <li className="resource-row" key={item.id}>
        <div><strong>{item.description}</strong><p>{t(item.kind === 'card_payment' ? 'Credit card bill payment' : 'Between asset accounts')} · {item.effectiveDate} · {formatCurrency(item.amountCents, language)} · {t(item.status)}</p></div>
        <div className="resource-actions">{item.status === 'planned' || item.status === 'pending' ? <button className="button button-secondary" disabled={busy} onClick={() => void act(item, 'settle')} type="button">{t('Settle')}</button> : null}{item.status === 'paid' ? <button className="button button-danger" disabled={busy} onClick={() => void act(item, 'reverse')} type="button">{t('Reverse')}</button> : null}</div>
      </li>)}</ul>
      {hasMore ? <button className="button button-secondary" onClick={() => void loadMore()} type="button">{t('Load more transfers')}</button> : null}
    </section> : showHistory && error && !isDialogOpen ? <p className="account-transfer-error form-error" role="alert">{error}</p> : null}
    {isDialogOpen ? <AppDialog onClose={() => setDialogOpen(false)} title={t('New transfer')}>
      <p className="app-modal-copy">{t('Move funds or pay a card bill between verified accounts.')}</p>
      <form className="account-transfer-form resource-form" onSubmit={(event) => void create(event)}>
      <label>{t('Transfer type')}<select value={kind} onChange={(event) => { setKind(event.target.value as 'asset_transfer' | 'card_payment'); setDestinationAccountId(''); }}><option value="asset_transfer">{t('Between asset accounts')}</option><option value="card_payment">{t('Credit card bill payment')}</option></select></label>
      <label>{t('Description')}<input required value={description} onChange={(event) => setDescription(event.target.value)} /></label>
      <label>{t('Amount (BRL)')}<MoneyInput name="amount" onAmountCentsChange={(amount) => setAmountCents(amount ?? undefined)} required valueCents={amountCents ?? null} /></label>
      <label>{t('Status')}<select value={status} onChange={(event) => setStatus(event.target.value as 'planned' | 'pending' | 'paid')}><option value="planned">{t('Planned')}</option><option value="pending">{t('Pending')}</option><option value="paid">{t('Paid')}</option></select></label>
      <label>{t('Effective date')}<input required max={todayInBrazil()} type="date" value={effectiveDate} onChange={(event) => { setEffectiveDate(event.target.value); setError(null); }} /></label>
      <label>{t('Source account')}<select value={sourceAccountId} onChange={(event) => { setSourceAccountId(event.target.value); setDestinationAccountId(''); setError(null); }}><option value="">{t('No account selected')}</option>{eligibleSources.map((account) => <option key={account.id} value={account.id}>{account.name}</option>)}</select></label>
      <label>{t('Destination account')}<select value={destinationAccountId} onChange={(event) => { setDestinationAccountId(event.target.value); setError(null); }}><option value="">{t('No account selected')}</option>{eligibleDestinations.map((account) => <option key={account.id} value={account.id}>{account.name}</option>)}</select></label>
      {error && <p className="form-error" role="alert">{error}</p>}
      <button className="button button-primary account-transfer-submit" disabled={busy} type="submit">{busy ? t('Saving…') : t('Save transfer')}</button>
    </form>
    </AppDialog> : null}
    </>;
}
