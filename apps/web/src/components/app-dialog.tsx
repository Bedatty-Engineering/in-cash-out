'use client';

import { useEffect, useRef, type MouseEvent, type ReactNode } from 'react';

import { useLanguage } from './language-provider';

interface AppDialogProps {
  readonly children: ReactNode;
  readonly onClose: () => void;
  readonly title: string;
  readonly titleId?: string;
}

export function AppDialog({ children, onClose, title, titleId = 'app-dialog-title' }: AppDialogProps) {
  const { t } = useLanguage();
  const dialogRef = useRef<HTMLElement>(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  useEffect(() => {
    const previousFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    dialogRef.current?.focus();
    function handleDialogKeys(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        onCloseRef.current();
        return;
      }
      if (event.key !== 'Tab') return;
      const focusable = dialogRef.current?.querySelectorAll<HTMLElement>(
        'button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), a[href], [tabindex]:not([tabindex="-1"])',
      );
      const first = focusable?.[0];
      const last = focusable?.[focusable.length - 1];
      if (first === undefined || last === undefined) event.preventDefault();
      else if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    }
    document.addEventListener('keydown', handleDialogKeys);
    return () => {
      document.removeEventListener('keydown', handleDialogKeys);
      previousFocus?.focus();
    };
  }, []);

  function closeOnBackdrop(event: MouseEvent<HTMLDivElement>) {
    if (event.target === event.currentTarget) onClose();
  }

  return (
    <div className="app-modal-backdrop" onMouseDown={closeOnBackdrop}>
      <section aria-labelledby={titleId} aria-modal="true" className="app-modal" ref={dialogRef} role="dialog" tabIndex={-1}>
        <header className="app-modal-heading">
          <h2 id={titleId}>{title}</h2>
          <button aria-label={t('Close')} className="icon-button icon-button-danger" onClick={onClose} type="button">×</button>
        </header>
        {children}
      </section>
    </div>
  );
}
