import type { Metadata } from 'next'

import { SplitWords } from '@/components/fx/SplitWords'
import { IssueCard } from '@/components/Issue'
import { Container } from '@/components/Section'
import { delay } from '@/lib/cx'
import { getIssues } from '@/lib/data'
import { pluralRu } from '@/lib/format'

export const dynamic = 'force-dynamic'

export const metadata: Metadata = { title: 'Архив номеров' }

export default async function IssuesPage() {
  const issues = await getIssues({ limit: 200 })
  return (
    <Container className="pt-14 lg:pt-24">
      <header className="mb-14 border-b border-ink pb-8 lg:mb-20 lg:pb-12">
        <p className="eyebrow rise text-accent" style={delay(100)}>
          Архив · {issues.length} {pluralRu(issues.length, ['номер', 'номера', 'номеров'])}
        </p>
        <h1 className="display mt-5 text-[4.5rem] leading-[0.85] lg:text-[11rem]">
          <SplitWords text="Номера" delay={200} />
        </h1>
      </header>
      {issues.length ? (
        <div className="grid grid-cols-2 gap-x-5 gap-y-14 md:grid-cols-3 lg:grid-cols-4 lg:gap-x-10 lg:gap-y-20">
          {issues.map((issue, i) => (
            <div key={issue.id} className={i % 2 === 1 ? 'lg:mt-20' : undefined}>
              <IssueCard issue={issue} revealDelay={(i % 4) * 90} />
            </div>
          ))}
        </div>
      ) : (
        <p className="font-serif text-2xl italic text-muted">Номеров пока нет.</p>
      )}
    </Container>
  )
}
