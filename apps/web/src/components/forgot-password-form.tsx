'use client';

import Link from 'next/link';
import { useState, type FormEvent } from 'react';

import { useLanguage } from './language-provider';
import { LoadingIndicator } from './loading-indicator';

export function ForgotPasswordForm() {
  const { t } = useLanguage();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [accepted, setAccepted] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError(null);
    const form = new FormData(event.currentTarget);
    try {
      const response = await fetch('/api/auth/recover', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ email: form.get('email') }),
      });
      if (!response.ok) {
        setError(t('Password recovery is unavailable. Try again later.'));
        setBusy(false);
        return;
      }
      setAccepted(true);
    } catch {
      setError(t('Password recovery is unavailable. Try again later.'));
      setBusy(false);
    }
  }

  if (accepted) {
    return (
      <div className="auth-result" role="status">
        <p>{t('If this email belongs to an account, a recovery link is available in the local Mailpit inbox.')}</p>
        <a className="auth-secondary-link" href="http://localhost:8025" target="_blank" rel="noreferrer">
          {t('Open local Mailpit')}
        </a>
        <Link className="auth-secondary-link" href="/login">{t('Back to sign in')}</Link>
      </div>
    );
  }

  return (
    <form className="auth-form" onSubmit={submit}>
      <label htmlFor="recovery-email">{t('Email address')}</label>
      <input autoComplete="email" id="recovery-email" name="email" required type="email" />
      {error === null ? null : <p className="form-error" role="alert">{error}</p>}
      <button aria-busy={busy} className="button button-primary" disabled={busy} type="submit">
        {busy ? <LoadingIndicator label={t('Sending recovery request…')} size="inline" /> : t('Send recovery link')}
      </button>
      <Link className="auth-secondary-link" href="/login">{t('Back to sign in')}</Link>
    </form>
  );
}
