import type { ReactNode } from 'react'

// Шаблон пересоздаётся при каждом переходе - страница мягко проявляется.
export default function Template({ children }: { children: ReactNode }) {
  return <div className="page-enter">{children}</div>
}
