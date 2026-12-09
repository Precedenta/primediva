import type { CSSProperties, ReactNode } from 'react'

import { cx } from '@/lib/cx'

type Props = {
  // размеры рамки: aspect-[4/5], h-[80svh] и т. п.
  className?: string
  // фото «открывается» шторкой при прокрутке
  reveal?: boolean
  // фото движется медленнее страницы
  parallax?: boolean
  // лёгкое приближение при наведении на карточку (нужен родитель .group)
  zoom?: boolean
  // задержка появления, мс
  delay?: number
  // пропорции, если рамка повторяет форму фото (ширина / высота)
  ratio?: number
  children: ReactNode
}

// Рамка для фото: обрезает, задаёт фон-заглушку и эффекты.
// Внутрь кладётся MediaImage с fill.
export function Frame({ className, reveal, parallax, zoom, delay, ratio, children }: Props) {
  const style = {
    ...(delay ? { '--d': `${delay}ms` } : {}),
    ...(ratio ? { aspectRatio: ratio } : {}),
  } as CSSProperties
  return (
    <div
      className={cx('frame', zoom && 'frame-zoom', className)}
      data-reveal={reveal ? 'image' : undefined}
      data-parallax={parallax ? '' : undefined}
      style={delay || ratio ? style : undefined}
    >
      <div className="frame-layer">{children}</div>
    </div>
  )
}
