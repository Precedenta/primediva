import Link from 'next/link'

import type { Article, Rubric } from '@/payload-types'
import { isAdvertisement } from '@/lib/adMarking'
import { cx, delay } from '@/lib/cx'
import { articleHref, asDoc, asMedia } from '@/lib/data'
import { pad2 } from '@/lib/format'

import { Frame } from './Frame'
import { MediaImage } from './MediaImage'

type Variant = 'portrait' | 'landscape' | 'hero'

const FRAME: Record<Variant, string> = {
  portrait: 'aspect-[4/5]',
  landscape: 'aspect-[3/2]',
  hero: 'aspect-[4/5] lg:aspect-[5/6]',
}

const TITLE: Record<Variant, string> = {
  portrait: 'text-[1.7rem] lg:text-[1.9rem]',
  landscape: 'text-[1.7rem] lg:text-[1.9rem]',
  hero: 'text-[2.3rem] lg:text-[3.4rem]',
}

type Props = {
  article: Article
  variant?: Variant
  // порядковый номер «01», «02»...
  index?: number
  priority?: boolean
  sizes?: string
  // задержка появления, мс
  revealDelay?: number
  className?: string
}

export function CardMeta({ article, className }: { article: Article; className?: string }) {
  const rubric = asDoc<Rubric>(article.rubric)
  return (
    <p className={cx('eyebrow flex flex-wrap items-center gap-x-3 text-muted', className)}>
      {rubric ? <span>{rubric.title}</span> : null}
      {isAdvertisement(article) ? (
        <span className="border border-current px-1.5 py-0.5 text-ink">Реклама</span>
      ) : null}
    </p>
  )
}

export function ArticleCard({
  article,
  variant = 'portrait',
  index,
  priority,
  sizes = '(min-width: 1024px) 33vw, (min-width: 640px) 50vw, 90vw',
  revealDelay = 0,
  className,
}: Props) {
  return (
    <article className={cx('group', className)} data-reveal="" style={delay(revealDelay)}>
      <Link href={articleHref(article)} className="block" data-cursor="Читать">
        <Frame className={FRAME[variant]} zoom>
          <MediaImage
            media={asMedia(article.heroImage)}
            size={variant === 'landscape' ? 'landscape' : 'portrait'}
            fill
            priority={priority}
            sizes={sizes}
          />
        </Frame>
        <div className="mt-5 flex gap-4">
          {typeof index === 'number' ? (
            <span className="eyebrow pt-[0.2rem] text-accent" aria-hidden="true">
              {pad2(index)}
            </span>
          ) : null}
          <div className="min-w-0">
            <CardMeta article={article} />
            <h3 className={cx('display mt-3 text-ink', TITLE[variant])}>
              <span className="group-link-line">{article.title}</span>
            </h3>
            {article.subtitle ? (
              <p className="mt-3 max-w-xl font-serif text-lg italic leading-snug text-muted">
                {article.subtitle}
              </p>
            ) : null}
          </div>
        </div>
      </Link>
    </article>
  )
}

// Мало материалов (один-два) - крупнее и со смещением, чтобы ряд
// не выглядел пустым.
function FewCards({ articles, startIndex }: { articles: Article[]; startIndex?: number }) {
  const idx = (i: number) => (typeof startIndex === 'number' ? startIndex + i : undefined)
  const [first, second] = articles
  return (
    <div className="grid gap-16 sm:grid-cols-2 sm:gap-x-6 lg:grid-cols-12 lg:gap-x-10">
      <ArticleCard
        article={first}
        index={idx(0)}
        variant="landscape"
        className="lg:col-span-6"
        sizes="(min-width: 1024px) 48vw, (min-width: 640px) 45vw, 90vw"
      />
      {second ? (
        <ArticleCard
          article={second}
          index={idx(1)}
          variant="landscape"
          className="lg:col-span-5 lg:col-start-8 lg:mt-28"
          sizes="(min-width: 1024px) 40vw, (min-width: 640px) 45vw, 90vw"
          revealDelay={120}
        />
      ) : null}
    </div>
  )
}

// Ряд карточек: на телефоне листается пальцем, на компьютере - три колонки.
export function CardRow({ articles, startIndex }: { articles: Article[]; startIndex?: number }) {
  if (articles.length < 3) return <FewCards articles={articles} startIndex={startIndex} />
  return (
    <div className="rail lg:mx-0 lg:grid-flow-row lg:auto-cols-auto lg:grid-cols-3 lg:gap-10 lg:overflow-visible lg:px-0">
      {articles.map((article, i) => (
        <ArticleCard
          key={article.id}
          article={article}
          index={typeof startIndex === 'number' ? startIndex + i : undefined}
          revealDelay={i * 110}
          className={i % 3 === 1 ? 'lg:mt-14' : undefined}
        />
      ))}
    </div>
  )
}

export function ArticleGrid({
  articles,
  startIndex,
}: {
  articles: Article[]
  startIndex?: number
}) {
  if (!articles.length)
    return <p className="font-serif text-2xl italic text-muted">Пока здесь пусто.</p>
  if (articles.length < 3) return <FewCards articles={articles} startIndex={startIndex} />
  return (
    <div className="grid grid-cols-1 gap-x-6 gap-y-16 sm:grid-cols-2 lg:grid-cols-3 lg:gap-x-10">
      {articles.map((article, i) => (
        <ArticleCard
          key={article.id}
          article={article}
          index={typeof startIndex === 'number' ? startIndex + i : undefined}
          revealDelay={(i % 3) * 90}
          className={i % 3 === 1 ? 'lg:mt-16' : undefined}
        />
      ))}
    </div>
  )
}

// Первый материал рубрики: большое фото и текст рядом.
export function FeatureCard({ article, index }: { article: Article; index?: number }) {
  const href = articleHref(article)
  return (
    <article className="group grid items-center gap-8 lg:grid-cols-12 lg:gap-10">
      <Link href={href} className="block lg:col-span-7" data-cursor="Читать">
        <Frame zoom parallax reveal className="aspect-[4/5] sm:aspect-[3/2]">
          <MediaImage
            media={asMedia(article.heroImage)}
            size="landscape"
            fill
            priority
            sizes="(min-width: 1024px) 58vw, 100vw"
          />
        </Frame>
      </Link>
      <div className="lg:col-span-4 lg:col-start-9" data-reveal="" style={delay(150)}>
        <div className="flex items-center gap-4">
          {typeof index === 'number' ? (
            <span className="eyebrow text-accent">{pad2(index)}</span>
          ) : null}
          <CardMeta article={article} />
        </div>
        <h2 className="display mt-5 text-[2.5rem] lg:text-[3.6rem]">
          <Link href={href} className="group-link-line">
            {article.title}
          </Link>
        </h2>
        {article.subtitle ? (
          <p className="mt-5 font-serif text-xl italic text-muted lg:text-2xl">
            {article.subtitle}
          </p>
        ) : null}
        <Link
          href={href}
          className="eyebrow link-line mt-8 inline-block py-1"
          data-magnetic=""
          tabIndex={-1}
        >
          Читать&nbsp;→
        </Link>
      </div>
    </article>
  )
}
