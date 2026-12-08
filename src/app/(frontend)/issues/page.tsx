import type { Metadata } from 'next'

import { IssueCard } from '@/components/Issue'
import { getIssues } from '@/lib/data'

export const dynamic = 'force-dynamic'

export const metadata: Metadata = { title: 'Архив номеров' }

export default async function IssuesPage() {
  const issues = await getIssues({ limit: 200 })
  return (
    <div className="mx-auto max-w-7xl px-5 py-10">
      <h1 className="mb-10 font-serif text-5xl">Архив номеров</h1>
      {issues.length ? (
        <div className="grid grid-cols-2 gap-6 md:grid-cols-3 lg:grid-cols-4">
          {issues.map((issue) => (
            <IssueCard key={issue.id} issue={issue} />
          ))}
        </div>
      ) : (
        <p className="text-neutral-500">Номеров пока нет.</p>
      )}
    </div>
  )
}
