import type { Metadata } from 'next'

import { ArticleGrid } from '@/components/ArticleCard'
import { searchArticles } from '@/lib/data'

export const dynamic = 'force-dynamic'

export const metadata: Metadata = { title: 'Поиск', robots: { index: false } }

type Props = { searchParams: Promise<{ q?: string | string[] }> }

export default async function SearchPage({ searchParams }: Props) {
  const raw = (await searchParams).q
  const query = (Array.isArray(raw) ? raw[0] : raw)?.slice(0, 100) ?? ''
  const results = query ? await searchArticles(query) : []

  return (
    <div className="mx-auto max-w-7xl px-5 py-10">
      <h1 className="mb-8 font-serif text-5xl">Поиск</h1>
      <form role="search" action="/search" className="mb-12 flex max-w-xl gap-3">
        <label htmlFor="q" className="sr-only">
          Что найти
        </label>
        <input
          id="q"
          name="q"
          type="search"
          defaultValue={query}
          placeholder="Имя, тема, бренд"
          className="min-w-0 flex-1 border-b border-neutral-900 px-1 py-2 text-lg outline-none focus:border-b-2"
        />
        <button type="submit" className="bg-neutral-900 px-5 py-2 text-sm uppercase tracking-widest text-white">
          Найти
        </button>
      </form>
      {query ? (
        <>
          <p className="mb-8 text-neutral-600">
            {results.length ? `Найдено: ${results.length}` : `По запросу «${query}» ничего не найдено.`}
          </p>
          <ArticleGrid articles={results} />
        </>
      ) : null}
    </div>
  )
}
