import type { Metadata, Viewport } from 'next';
import type { ReactNode } from 'react';
import { withBasePath } from '../lib/base-path';
import './globals.css';

// GitHub Pages cannot set response headers. The static export emits inline
// bootstrap scripts, so script-src and style-src allow 'unsafe-inline'.
// frame-ancestors is not valid in a meta policy.
export const CONTENT_SECURITY_POLICY =
  "default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; connect-src 'self'; object-src 'none'; base-uri 'self'; form-action 'self'";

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
        <meta httpEquiv="Content-Security-Policy" content={CONTENT_SECURITY_POLICY} />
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
