'use client'

// Плашка режима предпросмотра: сотрудник видит черновики.
import { usePathname } from 'next/navigation'

export function PreviewBar() {
  const pathname = usePathname()
  return (
    <div
      role="status"
      className="eyebrow fixed inset-x-0 bottom-0 z-[90] flex items-center justify-center gap-4 bg-accent px-4 py-3 text-paper"
    >
      <span>Предпросмотр: видны черновики</span>
      <a
        href={`/preview/exit?path=${encodeURIComponent(pathname)}`}
        className="underline underline-offset-4"
      >
        Выйти
      </a>
    </div>
  )
}
