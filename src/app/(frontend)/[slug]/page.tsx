import type { Metadata } from 'next'
import { notFound } from 'next/navigation'

import { ArticleGrid } from '@/components/ArticleCard'
import { Blocks } from '@/components/Blocks'
import { getArticles, getPageBySlug, getRubricBySlug } from '@/lib/data'

export const dynamic = 'force-dynamic'

// Первый уровень адреса - рубрика (/stil) или статическая страница
// (/o-zhurnale). Адреса у них не пересекаются: это проверяет админка.
type Props = { params: Promise<{ slug: string }> }

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug } = await params
  const rubric = await getRubricBySlug(slug)
  if (rubric) return { title: rubric.title, description: rubric.description ?? undefined }
  const page = await getPageBySlug(slug)
  if (page) return { title: page.meta?.title || page.title, description: page.meta?.description ?? undefined }
  return {}
}

export default async function SlugPage({ params }: Props) {
  const { slug } = await params

  const rubric = await getRubricBySlug(slug)
  if (rubric) {
    const articles = await getArticles({ where: { rubric: { equals: rubric.id } }, limit: 48 })
    return (
      <div className="mx-auto max-w-7xl px-5 py-10">
        <header className="mb-12 max-w-3xl">
          <h1 className="font-serif text-5xl md:text-6xl">{rubric.title}</h1>
          {rubric.description ? <p className="mt-4 text-lg text-neutral-600">{rubric.description}</p> : null}
        </header>
        <ArticleGrid articles={articles} />
      </div>
    )
  }

  const page = await getPageBySlug(slug)
  if (page) {
    return (
      <article className="mx-auto max-w-3xl px-5 py-10">
        <h1 className="mb-10 font-serif text-5xl leading-tight">{page.title}</h1>
        <Blocks blocks={page.content} />
      </article>
    )
  }

  notFound()
}
