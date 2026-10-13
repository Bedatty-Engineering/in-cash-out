'use client';

import { useCallback, useRef, useState } from 'react';

import { AppDialog } from './app-dialog';

export interface ConfirmationRequest {
  readonly title: string;
  readonly message: string;
  readonly confirmLabel: string;
  readonly cancelLabel: string;
  readonly tone?: 'primary' | 'success' | 'danger';
}

interface ConfirmationDialogProps {
  readonly request: ConfirmationRequest;
  readonly onCancel: () => void;
  readonly onConfirm: () => void;
}

export function ConfirmationDialog({ request, onCancel, onConfirm }: ConfirmationDialogProps) {
  const confirmClass = request.tone === 'danger' ? 'button-danger' : request.tone === 'success' ? 'button-success' : 'button-primary';
  return (
    <AppDialog onClose={onCancel} title={request.title} titleId="confirmation-dialog-title">
      <p className="app-modal-copy">{request.message}</p>
      <div className="confirmation-actions">
        <button className="button button-secondary" onClick={onCancel} type="button">{request.cancelLabel}</button>
        <button className={`button ${confirmClass}`} onClick={onConfirm} type="button">{request.confirmLabel}</button>
      </div>
    </AppDialog>
  );
}

export function useAppConfirmation() {
  const [request, setRequest] = useState<ConfirmationRequest | null>(null);
  const resolver = useRef<((confirmed: boolean) => void) | null>(null);

  const resolve = useCallback((confirmed: boolean) => {
    const current = resolver.current;
    resolver.current = null;
    setRequest(null);
    current?.(confirmed);
  }, []);

  const requestConfirmation = useCallback((nextRequest: ConfirmationRequest) => new Promise<boolean>((complete) => {
    resolver.current?.(false);
    resolver.current = complete;
    setRequest(nextRequest);
  }), []);

  return {
    requestConfirmation,
    confirmationDialog: request === null ? null : <ConfirmationDialog request={request} onCancel={() => resolve(false)} onConfirm={() => resolve(true)} />,
  };
}
