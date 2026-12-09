import Link from 'next/link'
import type { ReactNode } from 'react'

import { cx } from '@/lib/cx'

// Заголовок раздела: мелкая подпись, крупное название, ссылка «все».
export function SectionHead({
  id,
  eyebrow,
  title,
  description,
  link,
  className,
}: {
  id?: string
  eyebrow?: ReactNode
  title: ReactNode
  description?: string | null
  link?: { href: string; label: string }
  className?: string
}) {
  return (
    <div
      className={cx('mb-12 border-b border-ink pb-6 lg:mb-16 lg:pb-8', className)}
      data-reveal=""
    >
      <div className="flex items-end justify-between gap-6">
        <div className="min-w-0">
          {eyebrow ? <p className="eyebrow text-muted">{eyebrow}</p> : null}
          <h2 id={id} className="display mt-3 text-[3rem] lg:text-[5.75rem]">
            {title}
          </h2>
        </div>
        {link ? (
          <Link
            href={link.href}
            className="eyebrow link-line mb-2 hidden shrink-0 py-1 sm:inline-block"
            data-magnetic=""
          >
            {link.label}&nbsp;→
          </Link>
        ) : null}
      </div>
      {description ? (
        <p className="mt-4 max-w-2xl font-serif text-xl italic text-muted">{description}</p>
      ) : null}
      {link ? (
        <Link href={link.href} className="eyebrow link-line mt-6 inline-block py-1 sm:hidden">
          {link.label}&nbsp;→
        </Link>
      ) : null}
    </div>
  )
}

export function Container({ children, className }: { children: ReactNode; className?: string }) {
  return <div className={cx('mx-auto max-w-[1600px] px-5 lg:px-10', className)}>{children}</div>
}
