import type { CSSProperties } from 'react'

// Склеивает классы, пропуская пустые.
export const cx = (...names: (string | false | null | undefined)[]) =>
  names.filter(Boolean).join(' ')

// Задержка появления блока ([data-reveal]), мс.
export const delay = (ms: number) => ({ '--d': `${ms}ms` }) as CSSProperties
