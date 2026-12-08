import type { Metadata } from 'next'
import Link from 'next/link'
import { notFound } from 'next/navigation'

import { IssueCover } from '@/components/Issue'
import { articleHref, asDoc, getArticles, getIssueBySlug } from '@/lib/data'
import type { Rubric } from '@/payload-types'

export const dynamic = 'force-dynamic'

type Props = { params: Promise<{ slug: string }> }

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const issue = await getIssueBySlug((await params).slug)
  return issue ? { title: `Номер ${issue.number}: ${issue.title}` } : {}
}

export default async function IssuePage({ params }: Props) {
  const issue = await getIssueBySlug((await params).slug)
  if (!issue) notFound()

  const articles = await getArticles({
    where: { issue: { equals: issue.id } },
    sort: 'issueOrder',
    limit: 100,
  })

  return (
    <div className="mx-auto max-w-7xl px-5 py-10">
      <h1 className="sr-only">
        {issue.title}, номер {issue.number}
      </h1>
      <IssueCover issue={issue} priority linked={false} />

      <section aria-labelledby="contents" className="mx-auto mt-16 max-w-3xl">
        <h2 id="contents" className="mb-6 text-sm uppercase tracking-widest">
          В номере
        </h2>
        {articles.length ? (
          <ol className="divide-y divide-neutral-200 border-y border-neutral-900">
            {articles.map((article) => (
              <li key={article.id} className="py-5">
                <Link href={articleHref(article)} className="group block">
                  <span className="text-xs uppercase tracking-widest text-neutral-500">
                    {asDoc<Rubric>(article.rubric)?.title}
                  </span>
                  <span className="mt-1 block font-serif text-2xl leading-tight group-hover:underline">
                    {article.title}
                  </span>
                  {article.subtitle ? <span className="mt-1 block text-neutral-600">{article.subtitle}</span> : null}
                </Link>
              </li>
            ))}
          </ol>
        ) : (
          <p className="text-neutral-500">Материалы номера скоро появятся.</p>
        )}
      </section>
    </div>
  )
}
