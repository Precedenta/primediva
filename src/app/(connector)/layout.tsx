// Отдельная оболочка для страницы подключения чата: без меню и подвала
// сайта, в фирменных шрифтах и цветах.
import type { Metadata, Viewport } from 'next'
import type { ReactNode } from 'react'

import { fontVariables } from '../(frontend)/fonts'
import '../(frontend)/globals.css'

export const metadata: Metadata = {
  title: 'Подключение чата - PRIME DIVA',
  robots: { index: false, follow: false },
}

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  themeColor: '#f5f1ea',
}

export default function ConnectorLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="ru" className={fontVariables}>
      <body>
        <main className="grid min-h-svh place-items-center px-5 py-12">{children}</main>
      </body>
    </html>
  )
}
