import type { Metadata } from 'next'
import Link from 'next/link'
import { notFound, permanentRedirect } from 'next/navigation'

import { ArticleCard } from '@/components/ArticleCard'
import { Blocks } from '@/components/Blocks'
import { MediaImage } from '@/components/MediaImage'
import { adDisclosureLine, isAdvertisement } from '@/lib/adMarking'
import { articleHref, asDoc, asMedia, getArticleBySlug, getArticles } from '@/lib/data'
import type { Article, Person, Rubric } from '@/payload-types'

export const dynamic = 'force-dynamic'

type Props = { params: Promise<{ slug: string; article: string }> }

const TYPE_LABELS: Record<Article['type'], string> = {
  cover_story: 'Главная история',
  interview: 'Интервью',
  feature: 'Статья',
  topical: 'Злободневное',
  partner: 'Партнёрский материал',
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const article = await getArticleBySlug((await params).article)
  if (!article) return {}
  return {
    title: article.meta?.title || article.title,
    description: article.meta?.description || article.lead || undefined,
  }
}

function formatDate(date: string | null | undefined) {
  if (!date) return null
  return new Intl.DateTimeFormat('ru-RU', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Europe/Moscow' }).format(
    new Date(date),
  )
}

export default async function ArticlePage({ params }: Props) {
  const { slug: rubricSlug, article: articleSlug } = await params
  const article = await getArticleBySlug(articleSlug)
  if (!article) notFound()

  const rubric = asDoc<Rubric>(article.rubric)
  // Материал перенесли в другую рубрику - ведём на правильный адрес.
  if (rubric && rubric.slug !== rubricSlug) permanentRedirect(articleHref(article))

  const isAd = isAdvertisement(article)
  const erid = isAd ? article.advertising?.erid : null
  const longForm = article.type === 'interview' || article.type === 'cover_story'
  const hero = asMedia(article.heroImage)
  const people = (article.people ?? []).map((p) => asDoc<Person>(p)).filter((p): p is Person => Boolean(p))

  const related = rubric
    ? await getArticles({ where: { rubric: { equals: rubric.id }, id: { not_equals: article.id } }, limit: 3 })
    : []

  const heading = (
    <header className={longForm ? 'mx-auto max-w-3xl px-5 pt-10 text-center' : 'mx-auto max-w-3xl px-5 pt-10'}>
      {isAd ? (
        <p className="mb-4 inline-block border border-neutral-900 px-2 py-1 text-xs uppercase tracking-widest">Реклама</p>
      ) : null}
      <p className="text-xs uppercase tracking-widest text-neutral-500">
        {rubric ? (
          <Link href={`/${rubric.slug}`} className="hover:underline">
            {rubric.title}
          </Link>
        ) : null}
        {rubric ? ' · ' : null}
        {TYPE_LABELS[article.type]}
      </p>
      <h1 className="mt-4 font-serif text-4xl leading-tight md:text-6xl">{article.title}</h1>
      {article.subtitle ? <p className="mt-4 font-serif text-2xl text-neutral-700">{article.subtitle}</p> : null}
      {article.lead ? <p className="mt-8 text-xl leading-relaxed">{article.lead}</p> : null}
      {formatDate(article.publishedAt) ? (
        <p className="mt-6 text-sm text-neutral-500">{formatDate(article.publishedAt)}</p>
      ) : null}
    </header>
  )

  const heroFigure = hero ? (
    <figure className={longForm ? '' : 'mx-auto mt-10 max-w-5xl px-5'}>
      <div className={longForm ? 'relative h-[85svh] min-h-[420px] w-full bg-neutral-200' : 'relative aspect-[3/2] w-full bg-neutral-200'}>
        <MediaImage media={hero} size="landscape" fill priority sizes={longForm ? '100vw' : '(min-width: 1024px) 1024px, 100vw'} />
      </div>
      {hero.caption || hero.photographer ? (
        <figcaption className="mx-auto mt-2 max-w-5xl px-5 text-sm text-neutral-500">
          {hero.caption}
          {hero.caption && hero.photographer ? ' ' : null}
          {hero.photographer ? `Фото: ${hero.photographer}` : null}
        </figcaption>
      ) : null}
    </figure>
  ) : null

  return (
    <article>
      {/* Интервью и главная история: крупное фото на первый экран. */}
      {longForm ? (
        <>
          {heroFigure}
          {heading}
        </>
      ) : (
        <>
          {heading}
          {heroFigure}
        </>
      )}

      <div className="mx-auto max-w-3xl px-5 pt-10">
        <Blocks blocks={article.content} erid={erid} />

        {people.length ? (
          <p className="mt-12 text-sm">
            <span className="uppercase tracking-widest text-neutral-500">Герои: </span>
            {people.map((person, i) => (
              <span key={person.id}>
                {i > 0 ? ', ' : null}
                <Link href={`/people/${person.slug}`} className="underline underline-offset-4">
                  {person.name}
                </Link>
              </span>
            ))}
          </p>
        ) : null}

        {article.credits?.length ? (
          <dl className="mt-12 grid grid-cols-[auto_1fr] gap-x-6 gap-y-1 border-t border-neutral-200 pt-6 text-sm">
            {article.credits.map((credit) => (
              <div key={credit.id ?? `${credit.role}-${credit.name}`} className="contents">
                <dt className="text-neutral-500">{credit.role}</dt>
                <dd>{credit.name}</dd>
              </div>
            ))}
          </dl>
        ) : null}

        {isAd && article.advertising ? (
          <p className="mt-12 border-t border-neutral-200 pt-6 text-sm text-neutral-600" data-testid="ad-disclosure">
            {adDisclosureLine(article.advertising)}
          </p>
        ) : null}
      </div>

      {related.length ? (
        <aside aria-labelledby="related" className="mx-auto mt-20 max-w-7xl border-t border-neutral-900 px-5 pt-10">
          <h2 id="related" className="mb-8 text-sm uppercase tracking-widest">
            Читайте также
          </h2>
          <div className="grid grid-cols-1 gap-x-6 gap-y-10 sm:grid-cols-2 lg:grid-cols-3">
            {related.map((item) => (
              <ArticleCard key={item.id} article={item} />
            ))}
          </div>
        </aside>
      ) : null}
    </article>
  )
}
