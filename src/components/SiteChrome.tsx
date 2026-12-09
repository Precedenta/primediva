import Link from 'next/link'

import type { Footer, Navigation, Page, Rubric } from '@/payload-types'
import { asDoc, getSiteChrome } from '@/lib/data'

type LinkItem = NonNullable<Navigation['items']>[number] | NonNullable<Footer['links']>[number]

function linkHref(item: LinkItem): string | null {
  if (item.kind === 'rubric') return asDoc<Rubric>(item.rubric) ? `/${asDoc<Rubric>(item.rubric)!.slug}` : null
  if (item.kind === 'page') return asDoc<Page>(item.page) ? `/${asDoc<Page>(item.page)!.slug}` : null
  return item.url || null
}

export async function SiteHeader() {
  const { settings, navigation, rubrics } = await getSiteChrome()
  // Если меню не настроено - показываем рубрики.
  const items =
    navigation.items && navigation.items.length > 0
      ? navigation.items.map((item) => ({ label: item.label, href: linkHref(item) }))
      : [...rubrics.map((r) => ({ label: r.title, href: `/${r.slug}` })), { label: 'Номера', href: '/issues' }]

  return (
    <header className="border-b border-neutral-900">
      <div className="mx-auto max-w-7xl px-5 py-5 text-center md:py-8">
        <Link href="/" className="font-serif text-4xl tracking-[0.2em] md:text-6xl">
          {settings.siteName || 'PRIME DIVA'}
        </Link>
        {settings.tagline ? <p className="mt-2 text-sm text-neutral-600">{settings.tagline}</p> : null}
      </div>
      <nav aria-label="Разделы" className="border-t border-neutral-200">
        <ul className="mx-auto flex max-w-7xl gap-6 overflow-x-auto px-5 py-3 text-sm uppercase tracking-widest md:justify-center">
          {items.map((item) =>
            item.href ? (
              <li key={`${item.label}-${item.href}`} className="shrink-0">
                <Link href={item.href} className="hover:underline">
                  {item.label}
                </Link>
              </li>
            ) : null,
          )}
          <li className="shrink-0">
            <Link href="/search" className="hover:underline">
              Поиск
            </Link>
          </li>
        </ul>
      </nav>
    </header>
  )
}

export async function SiteFooter() {
  const { settings, footer } = await getSiteChrome()
  return (
    <footer className="mt-24 border-t border-neutral-900">
      <div className="mx-auto flex max-w-7xl flex-col gap-6 px-5 py-10 text-sm md:flex-row md:justify-between">
        <div>
          <p className="font-serif text-2xl tracking-[0.2em]">{settings.siteName || 'PRIME DIVA'}</p>
          {footer.note ? <p className="mt-3 max-w-md whitespace-pre-line text-neutral-600">{footer.note}</p> : null}
        </div>
        <ul className="flex flex-col gap-2">
          {(footer.links ?? []).map((item) => {
            const href = linkHref(item)
            return href ? (
              <li key={item.id ?? item.label}>
                <Link href={href} className="hover:underline">
                  {item.label}
                </Link>
              </li>
            ) : null
          })}
          {(settings.socials ?? []).map((social) => (
            <li key={social.id ?? social.url}>
              <a href={social.url} className="hover:underline" rel="noopener noreferrer">
                {social.label}
              </a>
            </li>
          ))}
        </ul>
      </div>
    </footer>
  )
}
