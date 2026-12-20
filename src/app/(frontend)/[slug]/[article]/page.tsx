import type { Metadata } from 'next'
import Link from 'next/link'
import { notFound, permanentRedirect, redirect } from 'next/navigation'
import type { ReactNode } from 'react'

import { CardRow } from '@/components/ArticleCard'
import { Blocks } from '@/components/Blocks'
import { CustomLayout } from '@/components/CustomLayout'
import { Frame } from '@/components/Frame'
import { SplitWords } from '@/components/fx/SplitWords'
import { MediaImage } from '@/components/MediaImage'
import { Container, SectionHead } from '@/components/Section'
import { adDisclosureLine, isAdvertisement } from '@/lib/adMarking'
import { delay } from '@/lib/cx'
import { sanitizeCss } from '@/lib/customLayout/css'
import { parseLayoutHtml } from '@/lib/customLayout/html'
import {
  articleHref,
  asDoc,
  asMedia,
  getArticleBySlug,
  getArticles,
  getMediaByIds,
  isPreview,
} from '@/lib/data'
import { formatDate, readingMinutes, readingTimeLabel, TYPE_LABELS } from '@/lib/format'
import type { Article, Media, Person, Rubric } from '@/payload-types'

export const dynamic = 'force-dynamic'

type Props = { params: Promise<{ slug: string; article: string }> }

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const article = await getArticleBySlug((await params).article)
  if (!article) return {}
  return {
    title: article.meta?.title || article.title,
    description: article.meta?.description || article.lead || undefined,
  }
}

function PhotoCredit({ media, className }: { media: Media | null; className?: string }) {
  if (!media?.caption && !media?.photographer) return null
  return (
    <p className={className}>
      {media.caption}
      {media.caption && media.photographer ? ' · ' : null}
      {media.photographer ? `Фото: ${media.photographer}` : null}
    </p>
  )
}

// Подпись над заголовком: «Реклама», рубрика, тип материала.
function Kicker({
  article,
  rubric,
  tone = 'dark',
}: {
  article: Article
  rubric: Rubric | null
  tone?: 'dark' | 'light'
}) {
  const isAd = isAdvertisement(article)
  return (
    <p
      className="eyebrow rise flex flex-wrap items-center justify-center gap-x-4 gap-y-2"
      style={delay(100)}
    >
      {isAd ? (
        <span
          className={
            tone === 'light'
              ? 'border border-paper px-2 py-1'
              : 'border border-ink px-2 py-1 text-ink'
          }
        >
          Реклама
        </span>
      ) : null}
      {rubric ? (
        <Link href={`/${rubric.slug}`} className="link-line">
          {rubric.title}
        </Link>
      ) : null}
      <span className={tone === 'light' ? 'text-blush' : 'text-accent'}>
        {TYPE_LABELS[article.type]}
      </span>
    </p>
  )
}

function Byline({
  article,
  minutes,
  className,
}: {
  article: Article
  minutes: number
  className?: string
}) {
  const parts = [formatDate(article.publishedAt), readingTimeLabel(minutes)].filter(Boolean)
  if (!parts.length) return null
  return (
    <p className={className} style={delay(900)}>
      {parts.map((part, i) => (
        <span key={i}>
          {i > 0 ? <span className="mx-3 opacity-50">·</span> : null}
          {part}
        </span>
      ))}
    </p>
  )
}

// Главная история: фото на весь экран, заголовок поверх.
function CoverHero({ article, rubric, hero, minutes }: HeroProps) {
  return (
    <header className="relative h-[calc(100svh-var(--header-h))] min-h-[36rem] overflow-hidden bg-ink text-paper">
      <div className="hero-scroll absolute inset-0">
        <div className="absolute -inset-8" data-depth="-14">
          <div className="hero-zoom absolute inset-0">
            <MediaImage media={hero} size="landscape" fill priority sizes="100vw" />
          </div>
        </div>
      </div>
      <div className="absolute inset-0 bg-gradient-to-t from-ink/90 via-ink/45 to-ink/15" />
      <div className="relative mx-auto flex h-full max-w-5xl flex-col items-center justify-end px-5 pb-14 text-center lg:pb-20">
        <Kicker article={article} rubric={rubric} tone="light" />
        <h1 className="display mt-6 text-[2.8rem] lg:text-[6rem]">
          <SplitWords text={article.title} delay={250} />
        </h1>
        {article.subtitle ? (
          <p
            className="rise mt-6 max-w-2xl font-serif text-xl italic text-paper/80 lg:text-[1.75rem]"
            style={delay(750)}
          >
            {article.subtitle}
          </p>
        ) : null}
        <Byline article={article} minutes={minutes} className="eyebrow rise mt-8 text-paper/60" />
      </div>
    </header>
  )
}

// Интервью: фото и заголовок рядом (на телефоне - друг под другом).
function SplitHero({ article, rubric, hero, minutes }: HeroProps) {
  return (
    <header className="grid lg:min-h-[calc(100svh-var(--header-h))] lg:grid-cols-2">
      <div className="relative h-[72svh] overflow-hidden bg-sand lg:h-auto lg:min-h-[calc(100svh-var(--header-h))]">
        <div className="absolute -inset-6" data-depth="-10">
          <div className="hero-zoom absolute inset-0">
            <MediaImage
              media={hero}
              size="portrait"
              fill
              priority
              sizes="(min-width: 1024px) 50vw, 100vw"
            />
          </div>
        </div>
      </div>
      <div className="flex flex-col items-center justify-center px-5 py-14 text-center lg:px-16 lg:py-20">
        <Kicker article={article} rubric={rubric} />
        <h1 className="display mt-6 text-[2.7rem] lg:text-[4.6rem]">
          <SplitWords text={article.title} delay={250} />
        </h1>
        {article.subtitle ? (
          <p
            className="rise mt-6 max-w-xl font-serif text-xl italic text-muted lg:text-2xl"
            style={delay(750)}
          >
            {article.subtitle}
          </p>
        ) : null}
        <Byline article={article} minutes={minutes} className="eyebrow rise mt-8 text-muted" />
        <PhotoCredit media={hero} className="eyebrow rise mt-10 text-[0.625rem] text-muted/70" />
      </div>
    </header>
  )
}

// Обычный материал: сначала заголовок, затем широкое фото.
function StandardHero({ article, rubric, hero, minutes }: HeroProps) {
  return (
    <header>
      <div className="mx-auto max-w-5xl px-5 pt-14 text-center lg:pt-24">
        <Kicker article={article} rubric={rubric} />
        <h1 className="display mt-6 text-[2.6rem] lg:text-[5rem]">
          <SplitWords text={article.title} delay={200} />
        </h1>
        {article.subtitle ? (
          <p
            className="rise mx-auto mt-6 max-w-2xl font-serif text-xl italic text-muted lg:text-2xl"
            style={delay(700)}
          >
            {article.subtitle}
          </p>
        ) : null}
        <Byline article={article} minutes={minutes} className="eyebrow rise mt-8 text-muted" />
      </div>
      {hero ? (
        <figure className="mx-auto mt-12 max-w-[1400px] px-5 lg:mt-16 lg:px-10">
          <div className="rise" style={delay(500)}>
            <Frame parallax className="aspect-[4/5] sm:aspect-[3/2]">
              <MediaImage
                media={hero}
                size="landscape"
                fill
                priority
                sizes="(min-width: 1400px) 1400px, 100vw"
              />
            </Frame>
          </div>
          <PhotoCredit media={hero} className="eyebrow mt-3 text-[0.625rem] text-muted" />
        </figure>
      ) : null}
    </header>
  )
}

type HeroProps = { article: Article; rubric: Rubric | null; hero: Media | null; minutes: number }

function Section({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="mt-14 border-t border-line pt-6">
      <p className="eyebrow mb-4 text-muted">{label}</p>
      {children}
    </div>
  )
}

export default async function ArticlePage({ params }: Props) {
  const { slug: rubricSlug, article: articleSlug } = await params
  const article = await getArticleBySlug(articleSlug)
  if (!article) notFound()

  const rubric = asDoc<Rubric>(article.rubric)
  // Материал перенесли в другую рубрику - ведём на правильный адрес
  // (в предпросмотре - временно: черновик ещё может поменяться).
  if (rubric && rubric.slug !== rubricSlug) {
    if (await isPreview()) redirect(articleHref(article))
    permanentRedirect(articleHref(article))
  }

  const isAd = isAdvertisement(article)
  const erid = isAd ? article.advertising?.erid : null
  const hero = asMedia(article.heroImage)
  const people = (article.people ?? [])
    .map((p) => asDoc<Person>(p))
    .filter((p): p is Person => Boolean(p))
  const minutes = readingMinutes(article.content, [article.lead])

  const related = rubric
    ? await getArticles({
        where: { rubric: { equals: rubric.id }, id: { not_equals: article.id } },
        limit: 3,
      })
    : []

  if (article.layoutMode === 'custom' && article.customLayout?.html?.trim()) {
    // Своя вёрстка: всё, что не прошло проверку, просто не показывается.
    const layout = parseLayoutHtml(article.customLayout.html)
    const { css } = sanitizeCss(article.customLayout.css)
    const media = await getMediaByIds(layout.mediaIds)
    return (
      <article>
        {isAd ? (
          <p className="eyebrow mx-auto flex max-w-5xl justify-center px-5 pt-6">
            <span className="border border-ink px-2 py-1 text-ink">Реклама</span>
          </p>
        ) : null}
        <CustomLayout
          nodes={layout.nodes}
          css={css}
          data={{ article, rubric, minutes, media, erid: erid ?? null }}
        />
        {isAd && article.advertising ? (
          <p
            className="mx-auto mt-14 max-w-[42.5rem] border-t border-line px-5 pt-6 text-sm leading-relaxed text-muted"
            data-testid="ad-disclosure"
          >
            {adDisclosureLine(article.advertising)}
          </p>
        ) : null}
        <Related related={related} rubric={rubric} />
      </article>
    )
  }

  const heroProps: HeroProps = { article, rubric, hero, minutes }
  const Hero = !hero
    ? StandardHero
    : article.type === 'cover_story'
      ? CoverHero
      : article.type === 'interview'
        ? SplitHero
        : StandardHero

  return (
    <article>
      <div className="read-progress" aria-hidden="true" />
      <Hero {...heroProps} />

      <div className="mx-auto max-w-[42.5rem] px-5 pt-14 lg:pt-20">
        {article.lead ? (
          <p
            className="mb-12 font-serif text-[1.6rem] leading-snug text-ink lg:text-[2rem]"
            data-reveal=""
          >
            {article.lead}
          </p>
        ) : null}

        <Blocks blocks={article.content} erid={erid} dropCap />

        {people.length ? (
          <Section label="Герои материала">
            <ul className="flex flex-wrap gap-x-6 gap-y-2 font-serif text-2xl">
              {people.map((person) => (
                <li key={person.id}>
                  <Link href={`/people/${person.slug}`} className="link-line">
                    {person.name}
                  </Link>
                </li>
              ))}
            </ul>
          </Section>
        ) : null}

        {article.credits?.length ? (
          <Section label="Над материалом работали">
            <dl className="grid grid-cols-[auto_1fr] gap-x-8 gap-y-2 text-sm">
              {article.credits.map((credit) => (
                <div key={credit.id ?? `${credit.role}-${credit.name}`} className="contents">
                  <dt className="text-muted">{credit.role}</dt>
                  <dd className="text-ink">{credit.name}</dd>
                </div>
              ))}
            </dl>
          </Section>
        ) : null}

        {isAd && article.advertising ? (
          <p
            className="mt-14 border-t border-line pt-6 text-sm leading-relaxed text-muted"
            data-testid="ad-disclosure"
          >
            {adDisclosureLine(article.advertising)}
          </p>
        ) : null}
      </div>

      <Related related={related} rubric={rubric} />
    </article>
  )
}

function Related({ related, rubric }: { related: Article[]; rubric: Rubric | null }) {
  if (!related.length) return null
  return (
    <Container className="pt-28 lg:pt-40">
      <aside aria-labelledby="related">
        <SectionHead
          id="related"
          eyebrow={rubric?.title}
          title="Читайте также"
          link={rubric ? { href: `/${rubric.slug}`, label: 'Вся рубрика' } : undefined}
        />
        <CardRow articles={related} />
      </aside>
    </Container>
  )
}
