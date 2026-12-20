'use client'

import { usePathname } from 'next/navigation'
import { useEffect, useRef } from 'react'

// Все «живые» эффекты сайта в одном месте:
// - появление блоков при прокрутке ([data-reveal] -> класс is-in);
// - положение мыши в CSS-переменных --mx/--my для параллакса ([data-depth]);
// - наклон карточек к курсору ([data-tilt]) и «магнитные» кнопки ([data-magnetic]);
// - курсор-кольцо с подписью ([data-cursor="Читать"]);
// - прогресс прокрутки: --progress у [data-scroll] (0..1) и --page-progress
//   у <html> - на них своя вёрстка материалов строит параллакс и индикаторы.
// Если в системе включено «уменьшить движение» или нет мыши - только
// появление блоков, без анимации.

const REVEAL_LINE = 0.9 // блок появляется, когда его верх выше 90% высоты окна

function useReveal(pathname: string) {
  useEffect(() => {
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    let frame = 0

    const check = () => {
      frame = 0
      const line = window.innerHeight * REVEAL_LINE
      document.querySelectorAll<HTMLElement>('[data-reveal]:not(.is-in)').forEach((el) => {
        if (reduce || el.getBoundingClientRect().top < line) el.classList.add('is-in')
      })
    }
    const schedule = () => {
      if (!frame) frame = window.requestAnimationFrame(check)
    }

    schedule()
    const observer = new MutationObserver(schedule)
    observer.observe(document.body, { childList: true, subtree: true })
    window.addEventListener('scroll', schedule, { passive: true })
    window.addEventListener('resize', schedule)
    return () => {
      observer.disconnect()
      window.removeEventListener('scroll', schedule)
      window.removeEventListener('resize', schedule)
      if (frame) window.cancelAnimationFrame(frame)
    }
  }, [pathname])
}

function useScrollProgress(pathname: string) {
  useEffect(() => {
    const root = document.documentElement
    let frame = 0
    const update = () => {
      frame = 0
      const max = root.scrollHeight - window.innerHeight
      root.style.setProperty('--page-progress', (max > 0 ? window.scrollY / max : 0).toFixed(4))
      const height = window.innerHeight
      document.querySelectorAll<HTMLElement>('[data-scroll]').forEach((el) => {
        const r = el.getBoundingClientRect()
        // 0 - верх элемента у нижнего края окна, 1 - низ элемента у верхнего
        const progress = Math.min(1, Math.max(0, (height - r.top) / (height + r.height)))
        el.style.setProperty('--progress', progress.toFixed(4))
      })
    }
    const schedule = () => {
      if (!frame) frame = window.requestAnimationFrame(update)
    }
    schedule()
    window.addEventListener('scroll', schedule, { passive: true })
    window.addEventListener('resize', schedule)
    return () => {
      window.removeEventListener('scroll', schedule)
      window.removeEventListener('resize', schedule)
      if (frame) window.cancelAnimationFrame(frame)
    }
  }, [pathname])
}

function usePointerEffects(cursorRef: React.RefObject<HTMLDivElement | null>) {
  useEffect(() => {
    const fine = window.matchMedia('(hover: hover) and (pointer: fine)').matches
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    if (!fine || reduce) return

    const root = document.documentElement
    root.classList.add('has-pointer')
    const cursor = cursorRef.current
    const label = cursor?.querySelector<HTMLElement>('.cursor-label') ?? null

    let x = window.innerWidth / 2
    let y = window.innerHeight / 2
    let cx = x
    let cy = y
    let target: Element | null = null
    let tilt: HTMLElement | null = null
    let magnet: HTMLElement | null = null
    let frame = 0
    let follow = 0

    const reset = (el: HTMLElement | null, ...props: string[]) => {
      if (el) for (const p of props) el.style.removeProperty(p)
    }

    const update = () => {
      frame = 0
      root.style.setProperty('--mx', ((x / window.innerWidth) * 2 - 1).toFixed(3))
      root.style.setProperty('--my', ((y / window.innerHeight) * 2 - 1).toFixed(3))

      const nextTilt = target?.closest<HTMLElement>('[data-tilt]') ?? null
      if (nextTilt !== tilt) reset(tilt, '--rx', '--ry')
      tilt = nextTilt
      if (tilt) {
        const r = tilt.getBoundingClientRect()
        tilt.style.setProperty('--rx', (((x - r.left) / r.width) * 2 - 1).toFixed(3))
        tilt.style.setProperty('--ry', (((y - r.top) / r.height) * 2 - 1).toFixed(3))
      }

      const nextMagnet = target?.closest<HTMLElement>('[data-magnetic]') ?? null
      if (nextMagnet !== magnet) reset(magnet, '--tx', '--ty')
      magnet = nextMagnet
      if (magnet) {
        const r = magnet.getBoundingClientRect()
        const dx = x - (r.left + r.width / 2)
        const dy = y - (r.top + r.height / 2)
        magnet.style.setProperty('--tx', `${(dx * 0.3).toFixed(1)}px`)
        magnet.style.setProperty('--ty', `${(dy * 0.4).toFixed(1)}px`)
      }

      if (cursor) {
        const labelled = target?.closest<HTMLElement>('[data-cursor]')
        const text = labelled?.dataset.cursor ?? ''
        const linked = target?.closest('a, button, label, input, textarea, select, [role="button"]')
        cursor.dataset.state = text ? 'label' : linked ? 'link' : 'idle'
        if (label && label.textContent !== text && text) label.textContent = text
      }
    }

    // Кольцо догоняет курсор с небольшой задержкой.
    const followCursor = () => {
      cx += (x - cx) * 0.2
      cy += (y - cy) * 0.2
      if (cursor) cursor.style.transform = `translate3d(${cx.toFixed(1)}px, ${cy.toFixed(1)}px, 0)`
      follow =
        Math.abs(x - cx) + Math.abs(y - cy) > 0.2 ? window.requestAnimationFrame(followCursor) : 0
    }

    const onMove = (event: PointerEvent) => {
      if (event.pointerType !== 'mouse') return
      x = event.clientX
      y = event.clientY
      target = event.target instanceof Element ? event.target : null
      if (cursor) cursor.dataset.visible = 'true'
      if (!frame) frame = window.requestAnimationFrame(update)
      if (!follow) follow = window.requestAnimationFrame(followCursor)
    }
    const onLeave = () => {
      if (cursor) cursor.dataset.visible = 'false'
      target = null
      if (!frame) frame = window.requestAnimationFrame(update)
    }

    window.addEventListener('pointermove', onMove, { passive: true })
    document.documentElement.addEventListener('pointerleave', onLeave)
    return () => {
      window.removeEventListener('pointermove', onMove)
      document.documentElement.removeEventListener('pointerleave', onLeave)
      if (frame) window.cancelAnimationFrame(frame)
      if (follow) window.cancelAnimationFrame(follow)
      reset(tilt, '--rx', '--ry')
      reset(magnet, '--tx', '--ty')
      root.classList.remove('has-pointer')
    }
  }, [cursorRef])
}

export function MotionLayer() {
  const pathname = usePathname()
  const cursorRef = useRef<HTMLDivElement>(null)
  useReveal(pathname)
  useScrollProgress(pathname)
  usePointerEffects(cursorRef)

  return (
    <div
      ref={cursorRef}
      className="cursor"
      aria-hidden="true"
      data-state="idle"
      data-visible="false"
    >
      <span className="cursor-label" />
    </div>
  )
}
