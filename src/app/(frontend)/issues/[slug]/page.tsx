import type { Metadata } from 'next'
import { notFound } from 'next/navigation'

import { SplitWords } from '@/components/fx/SplitWords'
import { PopCover } from '@/components/Issue'
import { type ContentsItem, IssueContents } from '@/components/IssueContents'
import { Container, SectionHead } from '@/components/Section'
import { isAdvertisement } from '@/lib/adMarking'
import { delay } from '@/lib/cx'
import { articleHref, asDoc, asMedia, getArticles, getIssueBySlug } from '@/lib/data'
import { formatMonth, pad2, pluralRu } from '@/lib/format'
import type { Person, Rubric } from '@/payload-types'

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
  const person = asDoc<Person>(issue.cover?.person)
  const items: ContentsItem[] = articles.map((article) => ({
    id: article.id,
    href: articleHref(article),
    title: article.title,
    subtitle: article.subtitle,
    rubric: asDoc<Rubric>(article.rubric)?.title,
    isAd: isAdvertisement(article),
    image: asMedia(article.heroImage),
  }))

  return (
    <Container className="pt-10 lg:pt-20">
      <header className="grid items-center gap-12 lg:grid-cols-12 lg:gap-10">
        <div className="rise lg:col-span-5" style={delay(200)}>
          <PopCover
            media={asMedia(issue.cover?.image)}
            priority
            sizes="(min-width: 1024px) 40vw, 90vw"
          />
        </div>
        <div className="lg:col-span-6 lg:col-start-7">
          <p className="eyebrow rise text-accent" style={delay(100)}>
            Номер {pad2(issue.number)} · {formatMonth(issue.releaseDate)}
          </p>
          <h1 className="display mt-5 text-[3.8rem] lg:text-[7.5rem]">
            <SplitWords text={issue.title} delay={250} />
            <span className="sr-only">, номер {issue.number}</span>
          </h1>
          {person ? (
            <p
              className="rise mt-5 font-serif text-xl italic text-muted lg:text-2xl"
              style={delay(600)}
            >
              На обложке - {person.name}
            </p>
          ) : null}
          {issue.cover?.lines?.length ? (
            <ul className="mt-10 border-t border-line">
              {issue.cover.lines.map((line, i) => (
                <li
                  key={line.id ?? line.text}
                  className="rise flex gap-5 border-b border-line py-4"
                  style={delay(700 + i * 90)}
                >
                  <span className="eyebrow pt-2 text-accent">{pad2(i + 1)}</span>
                  <span className="font-serif text-[1.45rem] leading-tight lg:text-[1.7rem]">
                    {line.text}
                  </span>
                </li>
              ))}
            </ul>
          ) : null}
        </div>
      </header>

      <section aria-labelledby="contents" className="pt-28 lg:pt-44">
        <SectionHead
          id="contents"
          eyebrow={
            items.length
              ? `${items.length} ${pluralRu(items.length, ['материал', 'материала', 'материалов'])}`
              : undefined
          }
          title="В номере"
          className="border-b-0 lg:mb-10"
        />
        {items.length ? (
          <IssueContents items={items} />
        ) : (
          <p className="font-serif text-2xl italic text-muted">Материалы номера скоро появятся.</p>
        )}
      </section>
    </Container>
  )
}
