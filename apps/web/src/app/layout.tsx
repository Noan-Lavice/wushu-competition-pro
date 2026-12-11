import type { Metadata, Viewport } from 'next';
import type { ReactNode } from 'react';
import { Providers } from '@/components/providers';
import './globals.css';

export const metadata: Metadata = {
  title: { default: 'Wushu Competition Pro', template: '%s · Wushu Competition Pro' },
  description: 'Gestion des compétitions de Wushu Taolu et Sanda sur réseau local.',
};

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
};

// Applique le thème avant le premier rendu (évite un flash clair en mode sombre).
const themeScript = `try{var t=localStorage.getItem('wcp-theme');if(t==='dark'||(!t&&matchMedia('(prefers-color-scheme: dark)').matches))document.documentElement.classList.add('dark')}catch(e){}`;

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="fr" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeScript }} />
      </head>
      <body>
        <Providers>{children}</Providers>
      </body>
    </html>
  );
}
