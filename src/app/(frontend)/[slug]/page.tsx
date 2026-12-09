import type { Metadata } from 'next'
import { notFound } from 'next/navigation'

import { ArticleGrid, FeatureCard } from '@/components/ArticleCard'
import { Blocks } from '@/components/Blocks'
import { SplitWords } from '@/components/fx/SplitWords'
import { Container } from '@/components/Section'
import { delay } from '@/lib/cx'
import { getArticles, getPageBySlug, getRubricBySlug, getSiteChrome } from '@/lib/data'
import { pluralRu } from '@/lib/format'

export const dynamic = 'force-dynamic'

// Первый уровень адреса - рубрика (/stil) или статическая страница
// (/o-zhurnale). Адреса у них не пересекаются: это проверяет админка.
type Props = { params: Promise<{ slug: string }> }

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug } = await params
  const rubric = await getRubricBySlug(slug)
  if (rubric) return { title: rubric.title, description: rubric.description ?? undefined }
  const page = await getPageBySlug(slug)
  if (page)
    return {
      title: page.meta?.title || page.title,
      description: page.meta?.description ?? undefined,
    }
  return {}
}

export default async function SlugPage({ params }: Props) {
  const { slug } = await params

  const rubric = await getRubricBySlug(slug)
  if (rubric) {
    const articles = await getArticles({ where: { rubric: { equals: rubric.id } }, limit: 48 })
    const [first, ...rest] = articles
    return (
      <Container className="pt-14 lg:pt-24">
        <header className="mb-16 border-b border-ink pb-10 lg:mb-24 lg:pb-14">
          <p className="eyebrow rise text-accent" style={delay(100)}>
            Рубрика · {articles.length}{' '}
            {pluralRu(articles.length, ['материал', 'материала', 'материалов'])}
          </p>
          <div className="mt-5 grid items-end gap-6 lg:grid-cols-12">
            <h1 className="display text-[4.5rem] leading-[0.85] lg:col-span-8 lg:text-[11rem]">
              <SplitWords text={rubric.title} delay={200} />
            </h1>
            {rubric.description ? (
              <p
                className="rise font-serif text-xl italic text-muted lg:col-span-4 lg:pb-4 lg:text-2xl"
                style={delay(600)}
              >
                {rubric.description}
              </p>
            ) : null}
          </div>
        </header>
        {first ? <FeatureCard article={first} index={1} /> : <ArticleGrid articles={[]} />}
        {rest.length ? (
          <div className="mt-24 lg:mt-40">
            <ArticleGrid articles={rest} startIndex={2} />
          </div>
        ) : null}
      </Container>
    )
  }

  const page = await getPageBySlug(slug)
  if (page) {
    const { settings } = await getSiteChrome()
    return (
      <article>
        <header className="mx-auto max-w-5xl px-5 pt-14 text-center lg:pt-24">
          <p className="eyebrow rise text-accent" style={delay(100)}>
            {settings.siteName || 'PRIME DIVA'}
          </p>
          <h1 className="display mt-6 text-[3.4rem] lg:text-[7rem]">
            <SplitWords text={page.title} delay={200} />
          </h1>
          <span
            aria-hidden="true"
            className="rise mx-auto mt-10 block h-16 w-px bg-ink/30"
            style={delay(600)}
          />
        </header>
        <div className="mx-auto max-w-[42.5rem] px-5 pt-10 lg:pt-14">
          <Blocks blocks={page.content} dropCap />
        </div>
      </article>
    )
  }

  notFound()
}
