import type { Metadata, Viewport } from 'next'
import type { ReactNode } from 'react'

import { SiteFooter, SiteHeader } from '@/components/SiteChrome'

import './globals.css'

const serverURL = process.env.NEXT_PUBLIC_SERVER_URL || 'http://localhost:3000'

export const metadata: Metadata = {
  metadataBase: new URL(serverURL),
  title: { default: 'PRIME DIVA', template: '%s - PRIME DIVA' },
  description: 'Журнал о людях, успехе и красивой жизни.',
  // На staging сайт закрыт от поисковиков (SITE_NOINDEX=true).
  robots: process.env.SITE_NOINDEX === 'true' ? { index: false, follow: false } : undefined,
}

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
}

export default function FrontendLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="ru">
      <body>
        <a
          href="#main"
          className="sr-only focus:not-sr-only focus:absolute focus:left-4 focus:top-4 focus:bg-white focus:p-2"
        >
          К содержанию
        </a>
        <SiteHeader />
        <main id="main">{children}</main>
        <SiteFooter />
      </body>
    </html>
  )
}
