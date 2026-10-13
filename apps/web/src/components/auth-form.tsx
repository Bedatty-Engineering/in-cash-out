'use client';

import { useState, type FormEvent } from 'react';
import Link from 'next/link';
import { LoadingIndicator } from './loading-indicator';
import { useLanguage } from './language-provider';

interface AuthFormProps {
  readonly nextPath: string;
}

export function AuthForm({ nextPath }: AuthFormProps) {
  const { t } = useLanguage();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError(null);
    const form = new FormData(event.currentTarget);
    try {
      const response = await fetch('/api/auth/login', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ email: form.get('email'), password: form.get('password') }),
      });
      if (!response.ok) {
        setError(response.status === 401 ? t('Check your email and password.') : t('Sign-in is unavailable. Try again.'));
        setBusy(false);
        return;
      }
      window.location.assign(nextPath);
    } catch {
      setError(t('Sign-in is unavailable. Try again.'));
      setBusy(false);
    }
  }

  return (
    <form className="auth-form" onSubmit={submit}>
      <label htmlFor="email">{t('Email address')}</label>
      <input autoComplete="username" id="email" name="email" required type="email" />
      <label htmlFor="password">{t('Password')}</label>
      <input autoComplete="current-password" id="password" name="password" required type="password" />
      {error === null ? null : <p className="form-error" role="alert">{error}</p>}
      <button aria-busy={busy} className="button button-primary" disabled={busy} type="submit">
        {busy ? <LoadingIndicator label={t('Signing in…')} size="inline" /> : t('Sign in')}
      </button>
      <Link className="auth-secondary-link" href="/forgot-password">{t('Forgot your password?')}</Link>
    </form>
  );
}
