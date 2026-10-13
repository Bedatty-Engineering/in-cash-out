'use client';

import Image from 'next/image';
import { usePathname } from 'next/navigation';
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { primaryNavigationItems, transactionNavigationItems } from '../lib/app-navigation';
import { isNavigationItemActive } from '../lib/language';
import { LanguageProvider, useLanguage } from './language-provider';
import { LoadingIndicator } from './loading-indicator';

interface Household {
  readonly id: string;
  readonly name: string;
}

interface AppSession {
  readonly households: readonly Household[];
  readonly user: { readonly email: string | null; readonly id: string; readonly name?: string | null };
}

const HouseholdContext = createContext<string | undefined>(undefined);
const UserContext = createContext<string | undefined>(undefined);
type RefreshHandler = () => void | Promise<unknown>;
type RegisterRefreshHandler = (handler: RefreshHandler) => () => void;
const RefreshRegistrationContext = createContext<RegisterRefreshHandler | null>(null);
const RefreshActionContext = createContext<{ readonly refreshing: boolean; readonly refresh: () => void } | null>(null);

export function RefreshButton({ disabled = false }: { readonly disabled?: boolean }) {
  const { t } = useLanguage();
  const refreshAction = useContext(RefreshActionContext);
  if (refreshAction === null) return null;
  return <button aria-busy={refreshAction.refreshing} aria-label={t('Refresh')} className="icon-button refresh-icon-button" disabled={disabled || refreshAction.refreshing} onClick={refreshAction.refresh} title={t('Refresh')} type="button">
    <svg aria-hidden="true" viewBox="0 0 24 24"><path d="M20 11a8 8 0 0 0-14.9-3M4 4v4h4M4 13a8 8 0 0 0 14.9 3M20 20v-4h-4" fill="none" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.8" /></svg>
    <span className="visually-hidden">{refreshAction.refreshing ? t('Refreshing…') : t('Refresh')}</span>
  </button>;
}
export const AUTO_REFRESH_INTERVAL_MS = 5 * 60 * 1000;

export function useRegisterRefreshHandler(handler: RefreshHandler): void {
  const register = useContext(RefreshRegistrationContext);
  useEffect(() => register?.(handler), [handler, register]);
}

export function useCurrentHouseholdId(): string | undefined {
  return useContext(HouseholdContext);
}

export function useCurrentUserId(): string | undefined {
  return useContext(UserContext);
}

export function TransactionWorkspaceNav({ pathname }: { readonly pathname: string }) {
  const { t } = useLanguage();
  return (
    <nav className="transaction-workspace-nav" aria-label={t('Transaction tools')}>
      {transactionNavigationItems.map(({ href, label }) => (
        <a aria-current={isNavigationItemActive(pathname, href) ? 'page' : undefined} href={href} key={href}>{t(label)}</a>
      ))}
    </nav>
  );
}

export function AppShell({ children }: { readonly children: ReactNode }) {
  return <LanguageProvider><AuthenticatedAppShell>{children}</AuthenticatedAppShell></LanguageProvider>;
}

function AuthenticatedAppShell({ children }: { readonly children: ReactNode }) {
  const [session, setSession] = useState<AppSession | null>(null);
  const [householdId, setHouseholdId] = useState<string>();
  const [refreshing, setRefreshing] = useState(false);
  const refreshHandlers = useRef(new Set<RefreshHandler>());
  const refreshInProgress = useRef(false);
  const pathname = usePathname();
  const { language, setLanguage, t } = useLanguage();

  const registerRefreshHandler = useCallback<RegisterRefreshHandler>((handler) => {
    refreshHandlers.current.add(handler);
    return () => { refreshHandlers.current.delete(handler); };
  }, []);

  const refreshActiveView = useCallback(async () => {
    if (refreshInProgress.current || refreshHandlers.current.size === 0) return;
    refreshInProgress.current = true;
    setRefreshing(true);
    try {
      await Promise.allSettled([...refreshHandlers.current].map((handler) => Promise.resolve().then(handler)));
    } finally {
      refreshInProgress.current = false;
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    const timer = window.setInterval(() => {
      if (document.visibilityState === 'visible') void refreshActiveView();
    }, AUTO_REFRESH_INTERVAL_MS);
    return () => window.clearInterval(timer);
  }, [refreshActiveView]);

  useEffect(() => {
    void fetch('/api/auth/session', { cache: 'no-store' }).then(async (response) => {
      if (!response.ok) {
        window.location.assign('/login');
        return;
      }
      const data = await response.json() as AppSession;
      setSession(data);
      const saved = window.localStorage.getItem('selected-household-id');
      const initial = data.households.find((household) => household.id === saved)?.id ?? data.households[0]?.id;
      setHouseholdId(initial);
    }).catch(() => window.location.assign('/login'));
  }, []);

  const currentHousehold = session?.households.find((household) => household.id === householdId);
  const contextValue = useMemo(() => householdId, [householdId]);

  if (session === null || currentHousehold === undefined) {
    return <main className="loading-screen"><LoadingIndicator label={t('Loading your household…')} size="screen" /></main>;
  }

  function chooseHousehold(nextId: string) {
    setHouseholdId(nextId);
    window.localStorage.setItem('selected-household-id', nextId);
  }

  async function signOut() {
    await fetch('/api/auth/logout', { method: 'POST' }).catch(() => undefined);
    window.location.assign('/login');
  }

  return (
    <UserContext.Provider value={session.user.id}>
      <HouseholdContext.Provider value={contextValue}>
    <RefreshRegistrationContext.Provider value={registerRefreshHandler}>
    <RefreshActionContext.Provider value={{ refreshing, refresh: () => void refreshActiveView() }}>
      <div className="app-frame">
        <header className="app-header">
          <a className="wordmark app-wordmark" href="/" aria-label="in-cash-out home">
            <span className="brand-symbol-wrap"><Image src="/in-cash-out-symbol.png" alt="" width={34} height={34} unoptimized /></span>
            <span className="app-brand-name">in-cash-out</span>
          </a>
          <nav className="primary-nav" aria-label={t('Main navigation')}>
            {primaryNavigationItems.map(({ href, label }) => (
              <a aria-current={pathname !== null && isNavigationItemActive(pathname, href) ? 'page' : undefined} href={href} key={href}>{t(label)}</a>
            ))}
          </nav>
          {session.households.length > 1 ? (
            <div className="account-controls">
              <label className="household-picker">
                <span className="visually-hidden">Household</span>
                <select value={householdId} onChange={(event) => chooseHousehold(event.currentTarget.value)}>
                  {session.households.map((household) => <option key={household.id} value={household.id}>{household.name}</option>)}
                </select>
              </label>
            </div>
          ) : null}
          <div className="header-preferences">
            <button
              aria-label={language === 'en' ? t('Switch to Brazilian Portuguese') : t('Switch to English')}
              aria-pressed={language === 'pt-BR'}
              className="language-toggle"
              onClick={() => setLanguage(language === 'en' ? 'pt-BR' : 'en')}
              title={t('Language')}
              type="button"
            >{language === 'en' ? 'PT-BR' : 'EN'}</button>
            <details className="user-menu">
              <summary aria-label={t('User menu')} title={t('User menu')}>
                <svg aria-hidden="true" viewBox="0 0 24 24" fill="none">
                  <circle cx="12" cy="8" r="3.5" />
                  <path d="M4.8 20c.8-3.5 3.3-5.4 7.2-5.4s6.4 1.9 7.2 5.4" />
                </svg>
              </summary>
              <div className="user-menu-panel">
                <span className="user-menu-name">{session.user.name?.trim() || session.user.email || t('Signed in')}</span>
                <button className="text-button" onClick={() => void signOut()} type="button">{t('Sign out')}</button>
              </div>
            </details>
          </div>
        </header>
        {children}
      </div>
    </RefreshActionContext.Provider>
    </RefreshRegistrationContext.Provider>
      </HouseholdContext.Provider>
    </UserContext.Provider>
  );
}
