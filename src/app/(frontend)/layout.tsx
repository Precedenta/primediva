import type { Metadata, Viewport } from 'next'
import type { ReactNode } from 'react'

import { MotionLayer } from '@/components/fx/MotionLayer'
import { PreviewBar } from '@/components/PreviewBar'
import { SiteFooter, SiteHeader } from '@/components/SiteChrome'
import { isPreview } from '@/lib/data'

import { fontVariables } from './fonts'
import './globals.css'

const serverURL = process.env.SERVER_URL || 'http://localhost:3000'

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
  themeColor: '#f5f1ea',
}

// Класс js ставится до отрисовки: блоки, которые «проявляются» при
// прокрутке, прячутся только если скрипты работают.
const JS_FLAG = "document.documentElement.classList.add('js')"

export default async function FrontendLayout({ children }: { children: ReactNode }) {
  const preview = await isPreview()
  return (
    <html lang="ru" className={fontVariables} suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: JS_FLAG }} />
      </head>
      <body>
        <div id="top" />
        <a
          href="#main"
          className="eyebrow sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-[80] focus:bg-paper focus:p-3"
        >
          К содержанию
        </a>
        <SiteHeader />
        <main id="main">{children}</main>
        <SiteFooter />
        <MotionLayer />
        {preview ? <PreviewBar /> : null}
      </body>
    </html>
  )
}
