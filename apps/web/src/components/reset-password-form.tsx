'use client';

import Link from 'next/link';
import { useEffect, useState, type FormEvent } from 'react';

import { useLanguage } from './language-provider';
import { LoadingIndicator } from './loading-indicator';

export function ResetPasswordForm() {
  const { t } = useLanguage();
  const [accessToken, setAccessToken] = useState<string | null>(null);
  const [tokenReady, setTokenReady] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [invalidLink, setInvalidLink] = useState(false);
  const [updated, setUpdated] = useState(false);

  useEffect(() => {
    const parameters = new URLSearchParams(window.location.hash.slice(1));
    const token = parameters.get('access_token');
    const recoveryType = parameters.get('type');
    if (token !== null && recoveryType === 'recovery') setAccessToken(token);
    window.history.replaceState(null, '', `${window.location.pathname}${window.location.search}`);
    setTokenReady(true);
  }, []);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    const form = new FormData(event.currentTarget);
    const password = form.get('password');
    const confirmation = form.get('confirm-password');
    if (typeof password !== 'string' || password.length === 0 || password !== confirmation) {
      setError(t('Passwords do not match.'));
      return;
    }
    if (accessToken === null) {
      setError(t('This recovery link is invalid or expired. Request a new one.'));
      return;
    }

    setBusy(true);
    try {
      const response = await fetch('/api/auth/password', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ accessToken, password }),
      });
      if (!response.ok) {
        if (response.status === 401) {
          setInvalidLink(true);
          setBusy(false);
          return;
        }
        setError(response.status === 400
            ? t('The password was rejected by the authentication service. Choose another password.')
            : t('Password could not be updated. Try again later.'));
        setBusy(false);
        return;
      }
      setAccessToken(null);
      setUpdated(true);
    } catch {
      setError(t('Password could not be updated. Try again later.'));
      setBusy(false);
    }
  }

  if (updated) {
    return (
      <div className="auth-result" role="status">
        <p>{t('Your password has been updated. You can now sign in with it.')}</p>
        <Link className="button button-primary" href="/login">{t('Back to sign in')}</Link>
      </div>
    );
  }

  if ((tokenReady && accessToken === null) || invalidLink) {
    return (
      <div className="auth-result">
        <p className="form-error" role="alert">{t('This recovery link is invalid or expired. Request a new one.')}</p>
        <Link className="button button-primary" href="/forgot-password">{t('Request another link')}</Link>
      </div>
    );
  }

  return (
    <form className="auth-form" onSubmit={submit}>
      <label htmlFor="new-password">{t('New password')}</label>
      <input autoComplete="new-password" id="new-password" name="password" required type="password" />
      <label htmlFor="confirm-password">{t('Confirm new password')}</label>
      <input autoComplete="new-password" id="confirm-password" name="confirm-password" required type="password" />
      {error === null ? null : <p className="form-error" role="alert">{error}</p>}
      <button aria-busy={busy || !tokenReady} className="button button-primary" disabled={busy || !tokenReady} type="submit">
        {busy ? <LoadingIndicator label={t('Updating password…')} size="inline" /> : t('Save new password')}
      </button>
    </form>
  );
}
