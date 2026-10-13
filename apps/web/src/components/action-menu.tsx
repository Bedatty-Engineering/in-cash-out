'use client';

import { useEffect, useRef, type MouseEvent, type ReactNode, type Ref } from 'react';
import { useLanguage } from './language-provider';

export function ActionMenu({ children, triggerRef }: { readonly children: ReactNode; readonly triggerRef?: Ref<HTMLElement> }) {
  const { t } = useLanguage();
  const menuRef = useRef<HTMLDetailsElement>(null);

  useEffect(() => {
    function closeOnOutsideClick(event: PointerEvent) {
      const menu = menuRef.current;
      if (menu?.open && event.target instanceof Node && !menu.contains(event.target)) {
        menu.open = false;
      }
    }

    document.addEventListener('pointerdown', closeOnOutsideClick);
    return () => document.removeEventListener('pointerdown', closeOnOutsideClick);
  }, []);

  function closeAfterAction(event: MouseEvent<HTMLDivElement>) {
    const target = event.target;
    if (!(target instanceof Element) || target.closest('button') === null) return;
    const menu = event.currentTarget.closest('details');
    if (menu !== null) {
      menu.open = false;
      menu.querySelector<HTMLElement>('summary')?.focus();
    }
  }

  return <details className="action-menu" ref={menuRef}>
    <summary className="button button-secondary action-menu-trigger" ref={triggerRef}>{t('More actions')}<span aria-hidden="true">⌄</span></summary>
    <div className="action-menu-panel" onClick={closeAfterAction}>{children}</div>
  </details>;
}
