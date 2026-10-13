'use client';

import { useCallback, useEffect, useState, type FormEvent } from 'react';
import dynamic from 'next/dynamic';

import { AppDialog } from '../../../components/app-dialog';
import { ActionMenu } from '../../../components/action-menu';
import { AccountForm } from '../../../components/account-form';
import { AccountEditForm } from '../../../components/account-edit-form';
import { AccountOpeningForm } from '../../../components/account-opening-form';
import { AccountTransferAudit } from '../../../components/account-transfer-audit';
import { AccountTransferManager } from '../../../components/account-transfer-manager';
import { RefreshButton, useCurrentHouseholdId, useRegisterRefreshHandler } from '../../../components/app-shell';
import { useLanguage } from '../../../components/language-provider';
import { LoadingIndicator } from '../../../components/loading-indicator';
import { formatCurrency } from '../../../lib/language';
import { accountTypeDisplayName } from '../../../lib/account-type';
import { useAppConfirmation } from '../../../components/confirmation-dialog';
import { MoneyInput } from '../../../components/money-input';
import { createIdempotencyKey } from '../../../lib/idempotency-key';

const AccountManualMovementDialog = dynamic(
  () => import('../../../components/account-manual-movement-dialog').then((module) => module.AccountManualMovementDialog),
  { ssr: false },
);

interface Account {
  readonly active: boolean;
  readonly id: string;
  readonly name: string;
  readonly balanceClass: 'asset' | 'credit_card_liability' | null;
  readonly currentBalanceCents: number | null;
  readonly opening: { readonly asOfDate: string; readonly balanceCents: number } | null;
  readonly type: string;
}

interface AccountTransfer {
  readonly id: string;
  readonly kind: 'asset_transfer' | 'card_payment';
  readonly description: string;
  readonly amountCents: number;
  readonly effectiveDate: string;
  readonly status: 'planned' | 'pending' | 'paid' | 'cancelled';
  readonly sourceAccountId: string | null;
  readonly destinationAccountId: string | null;
}

export function transfersForAccountMonth(transfers: readonly AccountTransfer[], accountId: string, month: string): readonly AccountTransfer[] {
  return transfers.filter((transfer) => (transfer.sourceAccountId === accountId || transfer.destinationAccountId === accountId)
    && (month === '' || transfer.effectiveDate.slice(0, 7) === month));
}

export function currentBrazilMonth(): string {
  const parts = new Intl.DateTimeFormat('en', { timeZone: 'America/Sao_Paulo', year: 'numeric', month: '2-digit' }).formatToParts(new Date());
  const year = parts.find((part) => part.type === 'year')?.value ?? '2000';
  const month = parts.find((part) => part.type === 'month')?.value ?? '01';
  return `${year}-${month}`;
}

type AccountAction = 'active' | 'delete';

interface AccountsOverviewProps {
  readonly householdId: string;
  readonly accounts: readonly Account[];
  readonly transfers: readonly AccountTransfer[];
  readonly onAdd: () => void;
  readonly onAddTransfer: () => void;
  readonly onAddManualMovement: (account: Account) => void;
  readonly onConfirmOpening: (account: Account) => void;
  readonly onEdit: (account: Account) => void;
  readonly onUpdate: (account: Account, action: AccountAction) => void;
  readonly onRemove: (account: Account) => void;
  readonly onEditTransfer: (transfer: AccountTransfer) => void;
  readonly onReverseTransfer: (transfer: AccountTransfer) => void;
  readonly onDeleteTransfer: (transfer: AccountTransfer) => void;
}

export function AccountsOverview({ householdId, accounts, transfers, onAdd, onAddTransfer, onAddManualMovement, onConfirmOpening, onEdit, onUpdate, onRemove, onEditTransfer, onReverseTransfer, onDeleteTransfer }: AccountsOverviewProps) {
  const { t, language } = useLanguage();
  const [transferMonth, setTransferMonth] = useState(currentBrazilMonth);
  const activeCount = accounts.filter((account) => account.active).length;
  const groups = [
    { key: 'assets', title: 'Accounts & wallets', description: 'Bank, savings, cash, wallet, and benefit accounts.', items: accounts.filter((account) => account.balanceClass === 'asset') },
    { key: 'cards', title: 'Credit cards', description: 'Credit cards and confirmed opening amounts owed.', items: accounts.filter((account) => account.balanceClass === 'credit_card_liability') },
    { key: 'setup', title: 'Accounts to set up', description: 'Confirm the account type before using these accounts.', items: accounts.filter((account) => account.balanceClass === null) },
  ];

  return (
    <div className="account-overview">
      <section className="account-total" aria-labelledby="account-total-title">
        <div>
          <div className="account-total-kicker-row">
            <span className="account-summary-help"><button aria-describedby="account-balance-help" aria-label={t('About account balances')} type="button">?</button><span className="account-summary-tooltip" id="account-balance-help" role="tooltip">{t('The opening balance is an end-of-day snapshot. Later transactions, transfers, loans, investments, and audited manual movements update the calculated balance. Credit cards show the amount owed.')}</span></span>
            <p className="panel-kicker">{t('Household accounts')}</p>
          </div>
          <h2 id="account-total-title">{t('Registered accounts')}</h2>
        </div>
        <p className="account-total-count" aria-live="polite">{accounts.length}</p>
        <div className="account-total-breakdown"><span>{t('Active accounts')} <strong>{activeCount}</strong></span><span>{t('Inactive accounts')} <strong>{accounts.length - activeCount}</strong></span></div>
      </section>

      {accounts.length === 0 ? <p className="empty-copy">{t('No accounts yet. Add one when you are ready.')}</p> : null}
      <header className="account-list-heading">
        <h2>{t('Accounts')}</h2>
        <div className="account-list-actions">
          <RefreshButton />
          <button className="button button-secondary" onClick={onAddTransfer} type="button">{t('New transfer')}</button>
          <button className="button button-primary" onClick={onAdd} type="button">{t('Add an account')}</button>
        </div>
      </header>
      <div className="account-grid">
        {groups.filter((group) => group.items.length > 0).map((group) => (
          <section className="account-card" aria-label={t(group.title)} key={group.key}>
            <div className="account-card-heading"><div><h2>{t(group.title)}</h2><p>{t(group.description)}</p></div><strong>{group.items.length}</strong></div>
            {group.items.length === 0 ? <p className="empty-copy">{t('No accounts in this group yet.')}</p> : <ul className="account-entry-list">{group.items.map((account) => {
              const allAccountTransfers = transfers.filter((transfer) => transfer.sourceAccountId === account.id || transfer.destinationAccountId === account.id);
              const accountTransfers = transfersForAccountMonth(transfers, account.id, transferMonth);
              return (
              <li className="account-entry-summary" key={account.id}>
                <div className="account-entry-details"><h3>{account.name}</h3><p>{accountTypeDisplayName(account.type, t)}</p>{account.opening === null ? <small>{t('Balance unavailable until the opening snapshot is confirmed.')}</small> : <><strong className="account-current-balance">{account.currentBalanceCents === null ? t('Balance unavailable') : formatCurrency(account.currentBalanceCents, language)}</strong><small>{t('Current balance')} <span aria-hidden="true">·</span> {t('Opening snapshot')}: {formatCurrency(account.opening.balanceCents, language)} <span aria-hidden="true">·</span> {account.opening.asOfDate}</small></>}{account.opening === null ? <button className="button button-secondary" onClick={() => onConfirmOpening(account)} type="button">{t('Confirm opening snapshot')}</button> : null}</div>
                <div className="account-entry-controls"><span className={`status-pill ${account.active ? 'status-paid' : 'status-cancelled'}`}>{account.active ? t('Active') : t('Inactive')}</span>{account.opening !== null ? <button className="button button-secondary" onClick={() => onAddManualMovement(account)} type="button">{t('Movements')}</button> : null}<button aria-label={`${t('Edit')} ${account.name}`} className="button button-secondary" onClick={() => onEdit(account)} type="button">{t('Edit')}</button><ActionMenu><button className="button button-secondary" onClick={() => onUpdate(account, 'active')} type="button">{account.active ? t('Deactivate') : t('Activate')}</button><button className="button button-danger" onClick={() => onRemove(account)} type="button">{t('Remove')}</button></ActionMenu></div>
                {allAccountTransfers.length > 0 ? <details className="account-transfers-inline"><summary>{t('Transfers')} ({accountTransfers.length})</summary><div className="account-transfer-section-heading"><span>{t('Transfers for this account')}</span><strong>{account.name}</strong></div><label className="account-transfer-month-filter">{t('Transfer month')}<input aria-label={`${t('Transfer month')} — ${account.name}`} className="transaction-period-input" type="month" value={transferMonth} onChange={(event) => setTransferMonth(event.currentTarget.value)} /></label>{accountTransfers.length === 0 ? <p className="empty-copy">{t('No transfers for this month.')}</p> : <ul>{accountTransfers.map((transfer) => {
                  const outgoing = transfer.sourceAccountId === account.id;
                  const counterpartyId = outgoing ? transfer.destinationAccountId : transfer.sourceAccountId;
                  const counterparty = accounts.find((candidate) => candidate.id === counterpartyId)?.name ?? t('Another account');
                  return <li key={transfer.id}><div className="account-transfer-inline-copy"><strong>{transfer.description}</strong><span>{t(transfer.kind === 'card_payment' ? 'Credit card bill payment' : outgoing ? 'Sent to' : 'Received from')} {counterparty} · {transfer.effectiveDate}</span><AccountTransferAudit accounts={accounts} householdId={householdId} transferId={transfer.id} /></div><div className="account-transfer-inline-actions"><strong>{formatCurrency(transfer.amountCents, language)}</strong><span className={`status-pill status-${transfer.status}`}>{t(transfer.status === 'paid' ? 'Transferred' : transfer.status)}</span>{transfer.status !== 'cancelled' ? <button className="button button-secondary" onClick={() => onEditTransfer(transfer)} type="button">{t('Edit transfer')}</button> : null}{transfer.status === 'paid' ? <button className="button button-danger" onClick={() => onReverseTransfer(transfer)} type="button">{t('Reverse')}</button> : null}<button className="button button-danger" onClick={() => onDeleteTransfer(transfer)} type="button">{t('Delete transfer')}</button></div></li>;
                })}</ul>}</details> : null}
              </li>
            );
            })}</ul>}
          </section>
        ))}
      </div>
    </div>
  );
}

function todayInBrazil(): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo' }).format(new Date());
}

export function AccountsContent({ householdId: householdIdOverride }: { readonly householdId?: string } = {}) {
  const { t, language } = useLanguage();
  const { requestConfirmation, confirmationDialog } = useAppConfirmation();
  const contextHouseholdId = useCurrentHouseholdId();
  const householdId = householdIdOverride ?? contextHouseholdId;
  const [accounts, setAccounts] = useState<readonly Account[]>([]);
  const [transfers, setTransfers] = useState<readonly AccountTransfer[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [transferError, setTransferError] = useState<string | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [accountDialogOpen, setAccountDialogOpen] = useState(false);
  const [transferDialogOpen, setTransferDialogOpen] = useState(false);
  const [openingAccount, setOpeningAccount] = useState<Account | null>(null);
  const [editingAccount, setEditingAccount] = useState<Account | null>(null);
  const [manualMovementAccount, setManualMovementAccount] = useState<Account | null>(null);
  const [editingTransfer, setEditingTransfer] = useState<AccountTransfer | null>(null);
  const [editKind, setEditKind] = useState<'asset_transfer' | 'card_payment'>('asset_transfer');
  const [editDescription, setEditDescription] = useState('');
  const [editAmountCents, setEditAmountCents] = useState<number>();
  const [editEffectiveDate, setEditEffectiveDate] = useState('');
  const [editSourceAccountId, setEditSourceAccountId] = useState('');
  const [editDestinationAccountId, setEditDestinationAccountId] = useState('');
  const [editTransferError, setEditTransferError] = useState<string | null>(null);
  const [savingTransferEdit, setSavingTransferEdit] = useState(false);
  const [reversingTransfer, setReversingTransfer] = useState<AccountTransfer | null>(null);
  const [reversalReason, setReversalReason] = useState('');
  const [reversalError, setReversalError] = useState<string | null>(null);
  const [savingReversal, setSavingReversal] = useState(false);

  const load = useCallback(async () => {
    if (householdId === undefined) return;
    setLoaded(false);
    const [response, transferResponse] = await Promise.all([
      fetch(`/api/v1/accounts?householdId=${encodeURIComponent(householdId)}&limit=100`, { cache: 'no-store' }).catch(() => undefined),
      fetch(`/api/v1/account-transfers?householdId=${encodeURIComponent(householdId)}&limit=100`, { cache: 'no-store' }).catch(() => undefined),
    ]);
    if (response === undefined || !response.ok) {
      setError(t('Accounts could not be loaded. Try again.'));
      setLoaded(true);
      return;
    }
    setError(null);
    setAccounts(await response.json() as readonly Account[]);
    if (transferResponse?.ok) {
      setTransfers(await transferResponse.json() as readonly AccountTransfer[]);
      setTransferError(null);
    } else {
      setTransferError(t('Transfers could not be loaded. Try again.'));
    }
    setLoaded(true);
  }, [householdId, t]);

  useRegisterRefreshHandler(load);
  useEffect(() => { void load(); }, [load]);

  async function updateAccount(account: Account, action: AccountAction) {
    if (householdId === undefined) return;
    if (action === 'delete' && !await requestConfirmation({ title: t('Remove account?'), message: t('Remove this account from the active list?'), confirmLabel: t('Remove'), cancelLabel: t('Cancel'), tone: 'danger' })) return;
    const response = await fetch(`/api/v1/accounts/${account.id}?householdId=${encodeURIComponent(householdId)}`, {
      method: action === 'delete' ? 'DELETE' : 'PATCH',
      ...(action === 'active' ? { headers: { 'content-type': 'application/json' }, body: JSON.stringify({ active: !account.active }) } : {}),
    }).catch(() => undefined);
    if (response === undefined || !response.ok) setError(t('The account could not be updated. Check administrator access and try again.'));
    else await load();
  }

  function startEditingTransfer(transfer: AccountTransfer) {
    setEditingTransfer(transfer);
    setEditKind(transfer.kind);
    setEditDescription(transfer.description);
    setEditAmountCents(transfer.amountCents);
    setEditEffectiveDate(transfer.effectiveDate);
    setEditSourceAccountId(transfer.sourceAccountId ?? '');
    setEditDestinationAccountId(transfer.destinationAccountId ?? '');
    setEditTransferError(null);
  }

  async function saveTransferEdit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (householdId === undefined || editingTransfer === null || editAmountCents === undefined) return;
    setSavingTransferEdit(true);
    setEditTransferError(null);
    const response = await fetch(`/api/v1/account-transfers/${editingTransfer.id}?householdId=${encodeURIComponent(householdId)}`, {
      method: 'PATCH',
      headers: { 'content-type': 'application/json', 'idempotency-key': createIdempotencyKey() },
      body: JSON.stringify({ kind: editKind, description: editDescription.trim(), amountCents: editAmountCents,
        competence: `${editEffectiveDate.slice(0, 7)}-01`, effectiveDate: editEffectiveDate,
        sourceAccountId: editSourceAccountId, destinationAccountId: editDestinationAccountId }),
    }).catch(() => undefined);
    setSavingTransferEdit(false);
    if (response === undefined || !response.ok) {
      setEditTransferError(t('The transfer could not be updated. Try again.'));
      return;
    }
    setEditingTransfer(null);
    await load();
  }

  async function saveTransferReversal(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (householdId === undefined || reversingTransfer === null) return;
    setSavingReversal(true);
    setReversalError(null);
    const response = await fetch(`/api/v1/account-transfers/${reversingTransfer.id}/reverse?householdId=${encodeURIComponent(householdId)}`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'idempotency-key': createIdempotencyKey() },
      body: JSON.stringify({ reason: reversalReason.trim() }),
    }).catch(() => undefined);
    setSavingReversal(false);
    if (response === undefined || !response.ok) {
      setReversalError(t('The transfer could not be updated. Try again.'));
      return;
    }
    setReversingTransfer(null);
    setReversalReason('');
    await load();
  }

  async function deleteAccountTransfer(transfer: AccountTransfer) {
    if (householdId === undefined || !await requestConfirmation({
      title: t('Delete transfer permanently?'),
      message: t('Deleting this transfer restores the balance in both accounts and permanently removes its audit history.'),
      confirmLabel: t('Delete permanently'), cancelLabel: t('Cancel'), tone: 'danger',
    })) return;
    const response = await fetch(`/api/v1/account-transfers/${transfer.id}?householdId=${encodeURIComponent(householdId)}`, {
      method: 'DELETE', headers: { 'idempotency-key': createIdempotencyKey() },
    }).catch(() => undefined);
    if (response === undefined || !response.ok) {
      setTransferError(t('The transfer could not be deleted. It may be automatically generated or part of a closed month.'));
      return;
    }
    setTransferError(null);
    await load();
  }

  if (householdId === undefined) return <LoadingIndicator label={t('Loading accounts…')} size="section" />;

  return (
    <>
      <div className="account-list-layout">
        {error === null ? null : <p className="form-error" role="alert">{error}</p>}
        {!loaded ? <LoadingIndicator label={t('Loading accounts…')} size="section" /> : <AccountsOverview householdId={householdId} accounts={accounts} transfers={transfers} onEditTransfer={startEditingTransfer} onReverseTransfer={(transfer) => { setReversingTransfer(transfer); setReversalReason(''); setReversalError(null); }} onDeleteTransfer={(transfer) => void deleteAccountTransfer(transfer)} onAdd={() => setAccountDialogOpen(true)} onAddTransfer={() => setTransferDialogOpen(true)} onAddManualMovement={setManualMovementAccount} onConfirmOpening={setOpeningAccount} onEdit={setEditingAccount} onUpdate={(account, action) => void updateAccount(account, action)} onRemove={(account) => void updateAccount(account, 'delete')} />}
        {transferError ? <p className="form-error" role="alert">{transferError}</p> : null}
      </div>
      {accountDialogOpen ? <AppDialog onClose={() => setAccountDialogOpen(false)} title={t('Add an account')}>
        <p className="app-modal-copy">{t('Choose the type that best describes where this money is held.')}</p>
        <AccountForm householdId={householdId} onSaved={(openingConfirmed) => { void load(); if (openingConfirmed) setAccountDialogOpen(false); }} />
      </AppDialog> : null}
      {openingAccount === null ? null : <AppDialog onClose={() => setOpeningAccount(null)} title={t('Confirm opening snapshot')}>
        <p className="app-modal-copy">{openingAccount.name}</p>
        <AccountOpeningForm accountId={openingAccount.id} balanceClass={openingAccount.balanceClass} householdId={householdId} onSaved={() => { setOpeningAccount(null); void load(); }} type={openingAccount.type} />
      </AppDialog>}
      {editingAccount === null ? null : <AppDialog onClose={() => setEditingAccount(null)} title={t('Edit account')}>
        <AccountEditForm account={{ ...editingAccount, openingConfirmed: editingAccount.opening !== null }} householdId={householdId} onSaved={() => { setEditingAccount(null); void load(); }} />
      </AppDialog>}
      {manualMovementAccount === null ? null : <AccountManualMovementDialog account={manualMovementAccount} householdId={householdId} onClose={() => setManualMovementAccount(null)} onSaved={() => void load()} />}
      <AccountTransferManager householdId={householdId} accounts={accounts} dialogOpen={transferDialogOpen} onDialogOpenChange={setTransferDialogOpen} onSaved={() => void load()} showNewButton={false} showHistory={false} />
      {editingTransfer ? <AppDialog onClose={() => { if (!savingTransferEdit) setEditingTransfer(null); }} title={t('Edit transfer')}>
        <p className="app-modal-copy">{t('Editing a paid transfer records the correction in the account history and recalculates both balances.')}</p>
        <form className="resource-form account-transfer-edit-form" onSubmit={(event) => void saveTransferEdit(event)}>
          <label>{t('Transfer type')}<select required value={editKind} onChange={(event) => { setEditKind(event.target.value as typeof editKind); setEditDestinationAccountId(''); }}><option value="asset_transfer">{t('Between asset accounts')}</option><option value="card_payment">{t('Credit card bill payment')}</option></select></label>
          <label>{t('Description')}<input required maxLength={300} value={editDescription} onChange={(event) => setEditDescription(event.target.value)} /></label>
          <label>{t('Amount (BRL)')}<MoneyInput name="edit-transfer-amount" onAmountCentsChange={(amount) => setEditAmountCents(amount ?? undefined)} required valueCents={editAmountCents ?? null} /></label>
          <label>{t('Effective date')}<input required type="date" max={todayInBrazil()} value={editEffectiveDate} onChange={(event) => setEditEffectiveDate(event.target.value)} /></label>
          <label>{t('Source account')}<select required value={editSourceAccountId} onChange={(event) => { setEditSourceAccountId(event.target.value); setEditDestinationAccountId(''); }}><option value="">{t('No account selected')}</option>{accounts.filter((account) => account.active && account.opening && account.balanceClass === 'asset').map((account) => <option key={account.id} value={account.id}>{account.name}</option>)}</select></label>
          <label>{t('Destination account')}<select required value={editDestinationAccountId} onChange={(event) => setEditDestinationAccountId(event.target.value)}><option value="">{t('No account selected')}</option>{accounts.filter((account) => account.active && account.opening && account.id !== editSourceAccountId && account.balanceClass === (editKind === 'card_payment' ? 'credit_card_liability' : 'asset')).map((account) => <option key={account.id} value={account.id}>{account.name}</option>)}</select></label>
          {editTransferError ? <p className="form-error" role="alert">{editTransferError}</p> : null}
          <button className="button button-primary" disabled={savingTransferEdit} type="submit">{savingTransferEdit ? t('Saving…') : t('Save changes')}</button>
        </form>
      </AppDialog> : null}
      {reversingTransfer ? <AppDialog onClose={() => { if (!savingReversal) setReversingTransfer(null); }} title={t('Reverse transfer?')}>
        <p className="app-modal-copy">{t('This records an opposite movement in both linked accounts and keeps the original transfer in the audit history.')}</p>
        <form className="resource-form" onSubmit={(event) => void saveTransferReversal(event)}>
          <label>{t('Reason for reversal')}<textarea required maxLength={500} value={reversalReason} onChange={(event) => setReversalReason(event.target.value)} /></label>
          {reversalError ? <p className="form-error" role="alert">{reversalError}</p> : null}
          <div className="resource-actions"><button className="button button-danger" disabled={savingReversal} type="submit">{savingReversal ? t('Saving…') : t('Reverse')}</button><button className="button button-secondary" disabled={savingReversal} onClick={() => setReversingTransfer(null)} type="button">{t('Cancel')}</button></div>
        </form>
      </AppDialog> : null}
      {confirmationDialog}
    </>
  );
}

export default function AccountsPage() {
  const { t } = useLanguage();
  return (
    <main className="content">
      <div className="page-heading"><div><p className="panel-kicker">{t('Your household setup')}</p><h1>{t('Accounts')}</h1><p className="muted-copy">{t('Keep the places where money lives easy to recognize.')}</p></div></div>
      <AccountsContent />
    </main>
  );
}
