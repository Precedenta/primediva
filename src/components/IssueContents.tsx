'use client'

import Link from 'next/link'
import { type CSSProperties, useEffect, useRef, useState } from 'react'

import { cx } from '@/lib/cx'
import { pad2 } from '@/lib/format'
import type { Media } from '@/payload-types'

import { MediaImage } from './MediaImage'

export type ContentsItem = {
  id: number
  href: string
  title: string
  subtitle?: string | null
  rubric?: string | null
  isAd: boolean
  image: Media | null
}

// Содержание номера. На компьютере за курсором плывёт фото материала,
// на который наведена мышь; остальные строки приглушаются.
export function IssueContents({ items }: { items: ContentsItem[] }) {
  const [active, setActive] = useState<number | null>(null)
  const [armed, setArmed] = useState(false)
  const boxRef = useRef<HTMLDivElement>(null)
  const listRef = useRef<HTMLOListElement>(null)

  useEffect(() => {
    const list = listRef.current
    const box = boxRef.current
    if (!list || !box) return
    if (!window.matchMedia('(hover: hover) and (pointer: fine)').matches) return
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return

    let x = 0
    let y = 0
    let cx = 0
    let cy = 0
    let frame = 0
    const loop = () => {
      const dx = x - cx
      cx += dx * 0.14
      cy += (y - cy) * 0.14
      const tilt = Math.max(-8, Math.min(8, dx * 0.04))
      box.style.transform = `translate3d(${cx.toFixed(1)}px, ${cy.toFixed(1)}px, 0) rotate(${tilt.toFixed(2)}deg)`
      frame = window.requestAnimationFrame(loop)
    }
    const onEnter = (event: PointerEvent) => {
      x = cx = event.clientX
      y = cy = event.clientY
      setArmed(true)
      if (!frame) frame = window.requestAnimationFrame(loop)
    }
    const onMove = (event: PointerEvent) => {
      x = event.clientX
      y = event.clientY
    }
    const onLeave = () => {
      setActive(null)
      window.cancelAnimationFrame(frame)
      frame = 0
    }
    list.addEventListener('pointerenter', onEnter)
    list.addEventListener('pointermove', onMove)
    list.addEventListener('pointerleave', onLeave)
    return () => {
      list.removeEventListener('pointerenter', onEnter)
      list.removeEventListener('pointermove', onMove)
      list.removeEventListener('pointerleave', onLeave)
      window.cancelAnimationFrame(frame)
    }
  }, [])

  return (
    <>
      <ol ref={listRef} className="border-t border-ink" data-active={active !== null}>
        {items.map((item, i) => (
          <li key={item.id} data-reveal="" style={{ '--d': `${(i % 6) * 70}ms` } as CSSProperties}>
            <Link
              href={item.href}
              onPointerEnter={() => setActive(i)}
              onFocus={() => setActive(i)}
              onBlur={() => setActive(null)}
              className={cx(
                'group grid grid-cols-[2.5rem_1fr_4.5rem] items-center gap-4 border-b border-line py-6 transition-opacity duration-500 lg:grid-cols-[6rem_1fr_12rem] lg:gap-8 lg:py-9',
                active !== null && active !== i && 'lg:opacity-35',
              )}
            >
              <span className="eyebrow self-start pt-3 text-accent lg:pt-5">{pad2(i + 1)}</span>
              <span className="min-w-0">
                <span className="display block text-[1.75rem] transition-[translate] duration-700 ease-lux group-hover:translate-x-4 lg:text-[3.4rem]">
                  {item.title}
                </span>
                {item.subtitle ? (
                  <span className="mt-2 block font-serif text-lg italic text-muted transition-[translate] delay-75 duration-700 ease-lux group-hover:translate-x-4 lg:text-xl">
                    {item.subtitle}
                  </span>
                ) : null}
              </span>
              <span className="relative aspect-[4/5] w-full overflow-hidden bg-sand lg:hidden">
                <MediaImage media={item.image} size="small" fill sizes="80px" />
              </span>
              <span className="eyebrow hidden text-right text-muted lg:block">
                {item.isAd ? (
                  <span className="mr-3 border border-current px-1.5 py-0.5 text-ink">Реклама</span>
                ) : null}
                {item.rubric}
              </span>
            </Link>
          </li>
        ))}
      </ol>

      <div
        ref={boxRef}
        aria-hidden="true"
        className="pointer-events-none fixed left-0 top-0 z-40 -ml-[8.5rem] -mt-[10.5rem] hidden h-[21rem] w-[17rem] lg:block"
      >
        <div
          className={cx(
            'relative h-full w-full overflow-hidden bg-sand shadow-[0_30px_60px_-30px_rgb(23_19_15/0.5)] transition-[opacity,scale] duration-500 ease-lux',
            active === null ? 'scale-75 opacity-0' : 'scale-100 opacity-100',
          )}
        >
          {armed
            ? items.map((item, i) => (
                <div
                  key={item.id}
                  className={cx(
                    'absolute inset-0 transition-opacity duration-500',
                    active === i ? 'opacity-100' : 'opacity-0',
                  )}
                >
                  <MediaImage
                    media={item.image ? { ...item.image, alt: '' } : null}
                    size="portrait"
                    fill
                    sizes="272px"
                  />
                </div>
              ))
            : null}
        </div>
      </div>
    </>
  )
}
