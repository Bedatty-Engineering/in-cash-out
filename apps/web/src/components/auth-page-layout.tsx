'use client';

import Image from 'next/image';
import type { ReactNode } from 'react';

import { useLanguage } from './language-provider';

interface AuthPageLayoutProps {
  readonly kicker: string;
  readonly heading: string;
  readonly description: string;
  readonly children: ReactNode;
}

export function AuthPageLayout({ kicker, heading, description, children }: AuthPageLayoutProps) {
  const { t } = useLanguage();
  return (
    <main className="login-layout">
      <section className="login-story" aria-label={t('in-cash-out home')}>
        <a className="wordmark" href="/" aria-label={t('in-cash-out home')}>
          <span className="brand-logo-wrap"><Image src="/in-cash-out-logo.png" alt="in-cash-out" width={212} height={75} priority unoptimized /></span>
        </a>
        <div className="story-copy">
          <p className="story-kicker">{t('A shared place for the everyday')}</p>
          <h1>{t('Money, in a steadier rhythm.')}</h1>
          <p>{t('Keep the small decisions in view, together.')}</p>
        </div>
        <p className="story-footnote">{t('Private to your household. Built for real life.')}</p>
      </section>
      <section className="login-panel" aria-labelledby="auth-panel-title">
        <div className="login-panel-inner">
          <p className="panel-kicker">{t(kicker)}</p>
          <h2 id="auth-panel-title">{t(heading)}</h2>
          <p className="muted-copy">{t(description)}</p>
          {children}
        </div>
      </section>
    </main>
  );
}
