'use client'

import Link from 'next/link'
import { usePathname } from 'next/navigation'
import {
  type CSSProperties,
  type ReactNode,
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
} from 'react'
import { createPortal } from 'react-dom'

import { cx } from '@/lib/cx'

export type NavItem = { label: string; href: string }

const isCurrent = (pathname: string, href: string) =>
  href === '/' ? pathname === '/' : pathname === href || pathname.startsWith(`${href}/`)

// Шапка: при прокрутке вниз уезжает, при прокрутке вверх возвращается.
export function HeaderShell({ children }: { children: ReactNode }) {
  const ref = useRef<HTMLElement>(null)

  useEffect(() => {
    const el = ref.current
    if (!el) return
    let last = window.scrollY
    let frame = 0
    const update = () => {
      frame = 0
      const y = window.scrollY
      el.dataset.scrolled = String(y > 16)
      if (Math.abs(y - last) < 8) return
      const menuOpen = document.documentElement.dataset.menu === 'open'
      el.dataset.hidden = String(!menuOpen && y > last && y > 320)
      last = y
    }
    const onScroll = () => {
      if (!frame) frame = window.requestAnimationFrame(update)
    }
    update()
    window.addEventListener('scroll', onScroll, { passive: true })
    return () => {
      window.removeEventListener('scroll', onScroll)
      if (frame) window.cancelAnimationFrame(frame)
    }
  }, [])

  return (
    <header ref={ref} className="site-header" data-scrolled="false" data-hidden="false">
      {children}
    </header>
  )
}

export function NavLinks({ items }: { items: NavItem[] }) {
  const pathname = usePathname()
  return (
    <ul className="flex items-center gap-7 xl:gap-9">
      {items.map((item) => {
        const current = isCurrent(pathname, item.href)
        return (
          <li key={item.href}>
            <Link
              href={item.href}
              aria-current={current ? 'page' : undefined}
              className={cx('eyebrow link-line py-1', current && 'bg-[length:100%_1px]!')}
            >
              {item.label}
            </Link>
          </li>
        )
      })}
    </ul>
  )
}

const subscribeNothing = () => () => {}

// Меню на весь экран (телефон).
export function MobileMenu({ items, note }: { items: NavItem[]; note?: string | null }) {
  const pathname = usePathname()
  // Меню открыто на той странице, где его открыли: перешли на другую - закрылось.
  const [openOn, setOpenOn] = useState<string | null>(null)
  const open = openOn === pathname
  const setOpen = (value: boolean) => setOpenOn(value ? pathname : null)
  const mounted = useSyncExternalStore(
    subscribeNothing,
    () => true,
    () => false,
  )
  const buttonRef = useRef<HTMLButtonElement>(null)
  const firstLinkRef = useRef<HTMLAnchorElement>(null)

  useEffect(() => {
    const root = document.documentElement
    if (!open) {
      delete root.dataset.menu
      root.style.removeProperty('overflow')
      return
    }
    root.dataset.menu = 'open'
    root.style.overflow = 'hidden'
    firstLinkRef.current?.focus({ preventScroll: true })
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setOpenOn(null)
        buttonRef.current?.focus()
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [open])

  const overlay = (
    <div
      id="site-menu"
      className="menu-overlay flex flex-col"
      data-open={open}
      role="dialog"
      aria-modal="true"
      aria-label="Меню"
      aria-hidden={!open}
    >
      <div className="flex h-[var(--header-h)] items-center justify-between px-5">
        <span className="wordmark text-[1.35rem]">PRIME DIVA</span>
        <button
          type="button"
          onClick={() => setOpen(false)}
          className="eyebrow py-2"
          tabIndex={open ? 0 : -1}
        >
          Закрыть
        </button>
      </div>
      <nav aria-label="Меню" className="flex flex-1 flex-col justify-center px-5">
        <ul className="space-y-1">
          {[{ label: 'Главная', href: '/' }, ...items, { label: 'Поиск', href: '/search' }].map(
            (item, i) => (
              <li key={item.href} className="menu-item" style={{ '--i': i } as CSSProperties}>
                <Link
                  ref={i === 0 ? firstLinkRef : undefined}
                  href={item.href}
                  onClick={() => setOpen(false)}
                  tabIndex={open ? 0 : -1}
                  aria-current={isCurrent(pathname, item.href) ? 'page' : undefined}
                  className="display flex items-baseline gap-4 py-1 text-[2.9rem] aria-[current=page]:italic aria-[current=page]:text-blush"
                >
                  <span className="eyebrow w-6 text-paper/40">
                    {String(i + 1).padStart(2, '0')}
                  </span>
                  {item.label}
                </Link>
              </li>
            ),
          )}
        </ul>
      </nav>
      {note ? (
        <p
          className="menu-item px-5 pb-8 font-serif text-lg italic text-paper/60"
          style={{ '--i': items.length + 2 } as CSSProperties}
        >
          {note}
        </p>
      ) : null}
    </div>
  )

  return (
    <>
      <button
        ref={buttonRef}
        type="button"
        onClick={() => setOpen(true)}
        aria-expanded={open}
        aria-controls="site-menu"
        className="-ml-1 flex items-center gap-3 py-2 pl-1 pr-2"
      >
        <span aria-hidden="true" className="flex w-6 flex-col gap-[5px]">
          <span className="h-px w-6 bg-current" />
          <span className="h-px w-4 bg-current" />
        </span>
        <span className="eyebrow sr-only sm:not-sr-only">Меню</span>
      </button>
      {mounted ? createPortal(overlay, document.body) : null}
    </>
  )
}
