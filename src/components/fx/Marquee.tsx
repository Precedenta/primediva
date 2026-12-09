import { Fragment } from 'react'

import { cx } from '@/lib/cx'

// Бегущая строка. Украшение: для экранных дикторов скрыта.
export function Marquee({ items, className }: { items: string[]; className?: string }) {
  const group = (copy: number) => (
    <div className="flex shrink-0 items-center" key={copy}>
      {/* дважды, чтобы лента была шире любого экрана */}
      {[...items, ...items].map((item, i) => (
        <Fragment key={`${copy}-${i}`}>
          <span className="px-6 md:px-10">{item}</span>
          <span className="text-[0.45em] text-accent">◆</span>
        </Fragment>
      ))}
    </div>
  )
  return (
    <div className={cx('marquee', className)} aria-hidden="true">
      <div className="marquee-track">{[0, 1].map(group)}</div>
    </div>
  )
}
