import type { Metadata } from 'next'
import Link from 'next/link'

import { ArticleGrid } from '@/components/ArticleCard'
import { Container } from '@/components/Section'
import { delay } from '@/lib/cx'
import { getRubrics, searchArticles } from '@/lib/data'
import { pluralRu } from '@/lib/format'

export const dynamic = 'force-dynamic'

export const metadata: Metadata = { title: 'Поиск', robots: { index: false } }

type Props = { searchParams: Promise<{ q?: string | string[] }> }

export default async function SearchPage({ searchParams }: Props) {
  const raw = (await searchParams).q
  const query = (Array.isArray(raw) ? raw[0] : raw)?.slice(0, 100) ?? ''
  const [results, rubrics] = await Promise.all([query ? searchArticles(query) : [], getRubrics()])

  return (
    <Container className="pt-14 lg:pt-24">
      <h1 className="eyebrow rise text-accent" style={delay(100)}>
        Поиск
      </h1>
      <form
        role="search"
        action="/search"
        className="rise mt-6 flex items-end gap-4 border-b border-ink pb-4"
        style={delay(200)}
      >
        <label htmlFor="q" className="sr-only">
          Что найти
        </label>
        <input
          id="q"
          name="q"
          type="search"
          defaultValue={query}
          placeholder="Имя, тема, бренд"
          className="display min-w-0 flex-1 bg-transparent text-[2.6rem] outline-none placeholder:text-ink/20 focus-visible:outline-none lg:text-[6rem]"
        />
        <button
          type="submit"
          aria-label="Найти"
          data-magnetic=""
          className="mb-2 grid h-14 w-14 shrink-0 place-items-center rounded-full border border-ink text-xl transition-colors duration-500 hover:bg-ink hover:text-paper lg:h-20 lg:w-20"
        >
          →
        </button>
      </form>

      {query ? (
        <p className="eyebrow mt-6 text-muted">
          {results.length
            ? `Найдено ${results.length} ${pluralRu(results.length, ['материал', 'материала', 'материалов'])}`
            : `По запросу «${query}» ничего не нашлось`}
        </p>
      ) : (
        <div className="rise mt-8 flex flex-wrap items-center gap-x-6 gap-y-3" style={delay(350)}>
          <span className="eyebrow text-muted">Или загляните в разделы:</span>
          {rubrics.map((rubric) => (
            <Link
              key={rubric.id}
              href={`/${rubric.slug}`}
              className="font-serif text-2xl italic link-line"
            >
              {rubric.title}
            </Link>
          ))}
        </div>
      )}

      {results.length ? (
        <div className="mt-16 lg:mt-24">
          <ArticleGrid articles={results} startIndex={1} />
        </div>
      ) : null}
    </Container>
  )
}
