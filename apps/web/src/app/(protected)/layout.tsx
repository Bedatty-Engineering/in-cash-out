import type { ReactNode } from 'react';

import { AppShell } from '../../components/app-shell';

export default function ProtectedLayout({ children }: { readonly children: ReactNode }) {
  return <AppShell>{children}</AppShell>;
}
