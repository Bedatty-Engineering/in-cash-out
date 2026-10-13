import type { ReactNode } from 'react';

import './globals.css';

export default function RootLayout({ children }: { readonly children: ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}

export const metadata = {
  description: 'A private shared space for household finances.',
  icons: {
    // Provide the conventional browser-tab relation alongside the PNG icon metadata.
    shortcut: '/favicon-32.png',
    icon: [
      { url: '/favicon-32.png', sizes: '32x32', type: 'image/png' },
      { url: '/icon-192.png', sizes: '192x192', type: 'image/png' },
    ],
    apple: '/icon-192.png',
  },
  title: 'in-cash-out',
};
