import type { Metadata, Viewport } from 'next';
import type { ReactNode } from 'react';
import { withBasePath } from '../lib/base-path';
import './globals.css';

export const metadata: Metadata = {
  title: 'iOPEX Task Tracker',
};

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        <link rel="icon" href={withBasePath('/favicon.svg')} type="image/svg+xml" />
        {/* Blocking src script: next/script beforeInteractive injects an inline
            bootstrap, which would not set the theme before first paint. */}
        {/* eslint-disable-next-line @next/next/no-sync-scripts */}
        <script src={withBasePath('/theme-init.js')} />
      </head>
      <body>{children}</body>
    </html>
  );
}
