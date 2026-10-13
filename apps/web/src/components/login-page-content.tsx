'use client';

import { AuthPageLayout } from './auth-page-layout';
import { AuthForm } from './auth-form';
import { LanguageProvider } from './language-provider';

function LoginPageContentInner({ nextPath }: { readonly nextPath: string }) {
  return (
    <AuthPageLayout
      kicker="Welcome back"
      heading="Sign in to your space"
      description="Use the email and password connected to your household."
    >
      <AuthForm nextPath={nextPath} />
    </AuthPageLayout>
  );
}

export function LoginPageContent({ nextPath, initialLanguage }: { readonly nextPath: string; readonly initialLanguage?: 'en' | 'pt-BR' }) {
  return <LanguageProvider {...(initialLanguage === undefined ? {} : { initialLanguage })}><LoginPageContentInner nextPath={nextPath} /></LanguageProvider>;
}
