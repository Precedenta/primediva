import Link from 'next/link'

import type { Article, Rubric } from '@/payload-types'
import { isAdvertisement } from '@/lib/adMarking'
import { articleHref, asDoc, asMedia } from '@/lib/data'

import { MediaImage } from './MediaImage'

export function ArticleCard({ article, priority }: { article: Article; priority?: boolean }) {
  const rubric = asDoc<Rubric>(article.rubric)
  return (
    <article className="group">
      <Link href={articleHref(article)} className="block">
        <div className="relative aspect-[4/5] overflow-hidden bg-neutral-200">
          <MediaImage
            media={asMedia(article.heroImage)}
            size="portrait"
            fill
            priority={priority}
            sizes="(min-width: 1024px) 33vw, (min-width: 640px) 50vw, 100vw"
            className="transition-transform duration-500 group-hover:scale-[1.02]"
          />
        </div>
        <div className="mt-3 flex gap-3 text-xs uppercase tracking-widest text-neutral-500">
          {rubric ? <span>{rubric.title}</span> : null}
          {isAdvertisement(article) ? <span>Реклама</span> : null}
        </div>
        <h3 className="mt-1 font-serif text-2xl leading-tight group-hover:underline">{article.title}</h3>
        {article.subtitle ? <p className="mt-1 text-neutral-600">{article.subtitle}</p> : null}
      </Link>
    </article>
  )
}

export function ArticleGrid({ articles }: { articles: Article[] }) {
  if (!articles.length) return <p className="text-neutral-500">Пока здесь пусто.</p>
  return (
    <div className="grid grid-cols-1 gap-x-6 gap-y-10 sm:grid-cols-2 lg:grid-cols-3">
      {articles.map((article) => (
        <ArticleCard key={article.id} article={article} />
      ))}
    </div>
  )
}
