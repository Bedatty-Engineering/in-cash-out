'use client';

import { ActionMenu } from './action-menu';
import { useLanguage } from './language-provider';

export type TransactionAction = 'cancel' | 'confirm' | 'settle' | 'unsettle' | 'delete' | 'edit-amount';

export function TransactionRowActions({ source = 'manual', status, onAction }: { readonly source?: 'manual' | 'recurrence' | 'installment' | 'income'; readonly status: string; readonly onAction: (action: TransactionAction) => void }) {
  const { t } = useLanguage();
  const primaryAction = status === 'planned' ? 'confirm' : status === 'pending' || status === 'overdue' ? 'settle' : null;
  const isGenerated = source !== 'manual';
  const canEditGeneratedAmount = isGenerated && (status === 'pending' || status === 'planned');
  const canUndoSettlement = status === 'paid';
  const hasSecondaryActions = isGenerated ? canEditGeneratedAmount || canUndoSettlement : true;

  return <div className="transaction-row-actions">
    {primaryAction === null ? null : <button className={`button ${primaryAction === 'settle' ? 'button-success' : 'button-primary'}`} onClick={() => onAction(primaryAction)} type="button">{t(primaryAction === 'confirm' ? 'Confirm' : 'Settle')}</button>}
    {hasSecondaryActions ? <ActionMenu>
      {isGenerated ? <>
        {canEditGeneratedAmount ? <button className="button button-secondary" onClick={() => onAction('edit-amount')} type="button">{t('Edit amount')}</button> : null}
        {canUndoSettlement ? <button className="button button-secondary" onClick={() => onAction('unsettle')} type="button">{t('Undo payment')}</button> : null}
      </> : <>
        {status === 'cancelled' ? null : <button className="button button-secondary" onClick={() => onAction('cancel')} type="button">{t('Cancel')}</button>}
        {canUndoSettlement ? <button className="button button-secondary" onClick={() => onAction('unsettle')} type="button">{t('Undo payment')}</button> : null}
        <button className="button button-danger" onClick={() => onAction('delete')} type="button">{t('Remove')}</button>
      </>}
    </ActionMenu> : null}
  </div>;
}
