import type { Metadata } from 'next';
import { Pirata_One, EB_Garamond, Fondamento } from 'next/font/google';
import './globals.css';
import Header from '@/components/Header';
import AuthGuard from '@/components/AuthGuard';
import VerifyEmailBanner from '@/components/VerifyEmailBanner';
import SessionRenewal from '@/components/SessionRenewal';

// Display face. Blackletter, bound to --font-heading and used only at >=28px
// on the logo, the hero, and the page h1 — see docs/design-guideline.md.
// Pirata One over UnifrakturMaguntia deliberately: authentic Fraktur is
// markedly harder to read, and legibility is the real risk with blackletter.
const pirataOne = Pirata_One({
  subsets: ['latin'],
  weight: '400',
  variable: '--font-pirata',
  display: 'swap',
  fallback: ['Georgia', 'Times New Roman', 'serif'],
});

// The readable workhorse: body, labels, nav, buttons, inputs, tables.
const ebGaramond = EB_Garamond({
  subsets: ['latin'],
  variable: '--font-garamond',
  display: 'swap',
  fallback: ['Georgia', 'Times New Roman', 'serif'],
});

// The board notices' hand (FS-S7HGK §Change: The notice board window; owner 2026-12-12): a broad-nib
// book hand, bound to --font-notice and used only on the notice board's notices, at >=12px — see
// docs/design-guideline.md "The notice hand". OFL 1.1. No DOM text uses it, so it is not preloaded:
// the canvas asks for it (src/render/canvasFont.ts) and redraws the board once it has it.
const fondamento = Fondamento({
  subsets: ['latin'],
  weight: '400',
  variable: '--font-fondamento',
  display: 'swap',
  preload: false,
  fallback: ['Georgia', 'Times New Roman', 'serif'],
});

export const metadata: Metadata = {
  title: 'The Age of Barrowspire',
  description: 'A tower stood over the town one morning. Its door is open. Few return whole.',
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en" className={`${pirataOne.variable} ${ebGaramond.variable} ${fondamento.variable}`}>
      <body>
        <AuthGuard>
          <SessionRenewal />
          <Header />
          <VerifyEmailBanner />
          {children}
        </AuthGuard>
      </body>
    </html>
  );
}
