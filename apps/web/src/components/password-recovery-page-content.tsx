'use client';

import { AuthPageLayout } from './auth-page-layout';
import { ForgotPasswordForm } from './forgot-password-form';
import { LanguageProvider } from './language-provider';
import { ResetPasswordForm } from './reset-password-form';

export function ForgotPasswordPageContent() {
  return (
    <LanguageProvider>
      <AuthPageLayout
        kicker="Account access"
        heading="Recover your password"
        description="Enter your account email. If it belongs to an account, a recovery link will be sent."
      >
        <ForgotPasswordForm />
      </AuthPageLayout>
    </LanguageProvider>
  );
}

export function ResetPasswordPageContent() {
  return (
    <LanguageProvider>
      <AuthPageLayout
        kicker="Account access"
        heading="Choose a new password"
        description="Use the recovery link to set a new password for your account."
      >
        <ResetPasswordForm />
      </AuthPageLayout>
    </LanguageProvider>
  );
}
