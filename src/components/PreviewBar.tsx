'use client'

// Плашка режима предпросмотра: сотрудник видит черновики или гость
// открыл ссылку на черновик (на 24 часа).
import { usePathname } from 'next/navigation'

export function PreviewBar({ label }: { label: string }) {
  const pathname = usePathname()
  return (
    <div
      role="status"
      className="eyebrow fixed inset-x-0 bottom-0 z-[90] flex items-center justify-center gap-4 bg-accent px-4 py-3 text-paper"
    >
      <span>{label}</span>
      <a
        href={`/preview/exit?path=${encodeURIComponent(pathname)}`}
        className="underline underline-offset-4"
      >
        Выйти
      </a>
    </div>
  )
}
