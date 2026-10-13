'use client';

import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';

import { readSavedLanguage, saveLanguage, translate, type AppLanguage } from '../lib/language';

interface LanguageContextValue {
  readonly language: AppLanguage;
  readonly setLanguage: (language: AppLanguage) => void;
  readonly t: (text: string) => string;
}

const LanguageContext = createContext<LanguageContextValue>({
  language: 'en',
  setLanguage: () => undefined,
  t: (text) => text,
});

export function LanguageProvider({ children, initialLanguage = 'en' }: { readonly children: ReactNode; readonly initialLanguage?: AppLanguage }) {
  const [language, setLanguageState] = useState<AppLanguage>(initialLanguage);

  useEffect(() => {
    try {
      setLanguageState(readSavedLanguage(window.localStorage));
    } catch {
      setLanguageState('en');
    }
  }, []);

  useEffect(() => {
    document.documentElement.lang = language === 'pt-BR' ? 'pt-BR' : 'en';
  }, [language]);

  const setLanguage = useCallback((nextLanguage: AppLanguage) => {
    try {
      saveLanguage(window.localStorage, nextLanguage);
    } catch {
      // Keep the selected language for this page session when browser storage is unavailable.
    }
    setLanguageState(nextLanguage);
  }, []);
  const value = useMemo<LanguageContextValue>(
    () => ({ language, setLanguage, t: (text) => translate(text, language) }),
    [language, setLanguage],
  );

  return <LanguageContext.Provider value={value}>{children}</LanguageContext.Provider>;
}

export function useLanguage(): LanguageContextValue {
  return useContext(LanguageContext);
}
