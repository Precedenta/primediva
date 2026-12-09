import Link from 'next/link'

import type { Footer, Navigation, Page, Rubric } from '@/payload-types'
import { delay } from '@/lib/cx'
import { asDoc, getSiteChrome } from '@/lib/data'

import { HeaderShell, MobileMenu, type NavItem, NavLinks } from './HeaderClient'

type LinkItem = NonNullable<Navigation['items']>[number] | NonNullable<Footer['links']>[number]

function linkHref(item: LinkItem): string | null {
  if (item.kind === 'rubric')
    return asDoc<Rubric>(item.rubric) ? `/${asDoc<Rubric>(item.rubric)!.slug}` : null
  if (item.kind === 'page')
    return asDoc<Page>(item.page) ? `/${asDoc<Page>(item.page)!.slug}` : null
  return item.url || null
}

async function navItems(): Promise<NavItem[]> {
  const { navigation, rubrics } = await getSiteChrome()
  // Если меню не настроено - показываем рубрики и архив номеров.
  if (navigation.items?.length) {
    return navigation.items
      .map((item) => ({ label: item.label, href: linkHref(item) }))
      .filter((item): item is NavItem => Boolean(item.href))
  }
  return [
    ...rubrics.map((r) => ({ label: r.title, href: `/${r.slug}` })),
    { label: 'Номера', href: '/issues' },
  ]
}

function SearchIcon() {
  return (
    <svg
      aria-hidden="true"
      width="20"
      height="20"
      viewBox="0 0 20 20"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.2"
    >
      <circle cx="8.5" cy="8.5" r="6" />
      <path d="m13 13 5 5" />
    </svg>
  )
}

export async function SiteHeader() {
  const [{ settings }, items] = await Promise.all([getSiteChrome(), navItems()])
  const name = settings.siteName || 'PRIME DIVA'

  return (
    <HeaderShell>
      <div className="mx-auto grid h-full max-w-[1600px] grid-cols-[1fr_auto_1fr] items-center px-5 lg:px-10">
        <div className="flex items-center">
          <div className="lg:hidden">
            <MobileMenu items={items} note={settings.tagline} />
          </div>
          <nav aria-label="Разделы" className="hidden lg:block">
            <NavLinks items={items} />
          </nav>
        </div>
        <Link
          href="/"
          className="logo wordmark text-[1.3rem] leading-none lg:text-[1.9rem]"
          aria-label={`${name} - на главную`}
        >
          {name}
        </Link>
        <div className="flex items-center justify-end">
          <Link
            href="/search"
            aria-label="Поиск"
            data-magnetic=""
            className="-mr-2 flex items-center gap-3 p-2"
          >
            <span className="eyebrow hidden lg:inline">Поиск</span>
            <SearchIcon />
          </Link>
        </div>
      </div>
    </HeaderShell>
  )
}

export async function SiteFooter() {
  const [{ settings, footer, rubrics }, items] = await Promise.all([getSiteChrome(), navItems()])
  const name = settings.siteName || 'PRIME DIVA'
  const links = (footer.links ?? [])
    .map((item) => ({ label: item.label, href: linkHref(item), id: item.id }))
    .filter((item): item is { label: string; href: string; id: string | null | undefined } =>
      Boolean(item.href),
    )

  return (
    <footer className="relative mt-32 overflow-hidden bg-ink text-paper md:mt-40">
      <div className="mx-auto max-w-[1600px] px-5 pt-20 lg:px-10 lg:pt-28">
        <div className="grid gap-12 lg:grid-cols-12">
          <div className="lg:col-span-5" data-reveal="">
            {settings.tagline ? (
              <p className="display max-w-md text-[2.4rem] italic text-paper/90 lg:text-[3.4rem]">
                {settings.tagline}
              </p>
            ) : null}
          </div>
          <nav
            aria-label="Разделы журнала"
            className="lg:col-span-2 lg:col-start-7"
            data-reveal=""
            style={delay(80)}
          >
            <p className="eyebrow mb-5 text-paper/45">Разделы</p>
            <ul className="space-y-3 font-serif text-xl">
              {(rubrics.length
                ? rubrics.map((r) => ({ label: r.title, href: `/${r.slug}` }))
                : items
              ).map((item) => (
                <li key={item.href}>
                  <Link href={item.href} className="link-line">
                    {item.label}
                  </Link>
                </li>
              ))}
              <li>
                <Link href="/issues" className="link-line">
                  Архив номеров
                </Link>
              </li>
            </ul>
          </nav>
          {links.length ? (
            <div className="lg:col-span-2" data-reveal="" style={delay(160)}>
              <p className="eyebrow mb-5 text-paper/45">Журнал</p>
              <ul className="space-y-3 font-serif text-xl">
                {links.map((item) => (
                  <li key={item.id ?? item.href}>
                    <Link href={item.href} className="link-line">
                      {item.label}
                    </Link>
                  </li>
                ))}
              </ul>
            </div>
          ) : null}
          {settings.socials?.length ? (
            <div className="lg:col-span-2" data-reveal="" style={delay(240)}>
              <p className="eyebrow mb-5 text-paper/45">Мы в сетях</p>
              <ul className="space-y-3 font-serif text-xl">
                {settings.socials.map((social) => (
                  <li key={social.id ?? social.url}>
                    <a href={social.url} className="link-line" rel="noopener noreferrer">
                      {social.label}
                    </a>
                  </li>
                ))}
              </ul>
            </div>
          ) : null}
        </div>

        <p
          aria-hidden="true"
          className="footer-wordmark mt-20 select-none whitespace-nowrap text-center lg:mt-28"
        >
          {name}
        </p>

        <div className="flex flex-col gap-4 border-t border-paper/15 py-8 text-xs text-paper/50 md:flex-row md:items-center md:justify-between">
          {footer.note ? <p className="whitespace-pre-line">{footer.note}</p> : <span />}
          <a
            href="#top"
            className="eyebrow link-line self-start text-paper/70 md:self-auto"
            data-magnetic=""
          >
            Наверх ↑
          </a>
        </div>
      </div>
    </footer>
  )
}
