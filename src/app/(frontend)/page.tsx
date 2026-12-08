import Link from 'next/link'

import { ArticleCard, ArticleGrid } from '@/components/ArticleCard'
import { IssueCard, IssueCover } from '@/components/Issue'
import { getArticles, getCurrentIssue, getIssues, getRubrics } from '@/lib/data'

export const dynamic = 'force-dynamic'

export default async function HomePage() {
  const [issue, latest, rubrics] = await Promise.all([getCurrentIssue(), getArticles({ limit: 6 }), getRubrics()])
  const [previousIssues, rubricSections] = await Promise.all([
    getIssues({ limit: 4, excludeId: issue?.id }),
    Promise.all(
      rubrics.map(async (rubric) => ({
        rubric,
        articles: await getArticles({ where: { rubric: { equals: rubric.id } }, limit: 3 }),
      })),
    ),
  ])

  return (
    <div className="mx-auto max-w-7xl px-5">
      {issue ? (
        <section aria-labelledby="current-issue" className="py-10">
          <h2 id="current-issue" className="sr-only">
            Текущий номер
          </h2>
          <IssueCover issue={issue} priority />
        </section>
      ) : null}

      <section aria-labelledby="latest" className="py-10">
        <h2 id="latest" className="mb-8 text-sm uppercase tracking-widest">
          Свежее
        </h2>
        <ArticleGrid articles={latest} />
      </section>

      {rubricSections
        .filter((section) => section.articles.length > 0)
        .map(({ rubric, articles }) => (
          <section key={rubric.id} aria-labelledby={`rubric-${rubric.id}`} className="border-t border-neutral-200 py-10">
            <div className="mb-8 flex items-baseline justify-between">
              <h2 id={`rubric-${rubric.id}`} className="font-serif text-3xl">
                {rubric.title}
              </h2>
              <Link href={`/${rubric.slug}`} className="text-sm uppercase tracking-widest hover:underline">
                Все материалы
              </Link>
            </div>
            <div className="grid grid-cols-1 gap-x-6 gap-y-10 sm:grid-cols-2 lg:grid-cols-3">
              {articles.map((article) => (
                <ArticleCard key={article.id} article={article} />
              ))}
            </div>
          </section>
        ))}

      {previousIssues.length > 0 ? (
        <section aria-labelledby="previous-issues" className="border-t border-neutral-200 py-10">
          <div className="mb-8 flex items-baseline justify-between">
            <h2 id="previous-issues" className="font-serif text-3xl">
              Предыдущие номера
            </h2>
            <Link href="/issues" className="text-sm uppercase tracking-widest hover:underline">
              Архив
            </Link>
          </div>
          <div className="grid grid-cols-2 gap-6 lg:grid-cols-4">
            {previousIssues.map((item) => (
              <IssueCard key={item.id} issue={item} />
            ))}
          </div>
        </section>
      ) : null}
    </div>
  )
}
