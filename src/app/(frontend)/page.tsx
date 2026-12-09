import Link from 'next/link'

import { ArticleCard } from '@/components/ArticleCard'
import { Marquee } from '@/components/fx/Marquee'
import { SplitWords } from '@/components/fx/SplitWords'
import { IssueCard, PopCover } from '@/components/Issue'
import { MediaImage } from '@/components/MediaImage'
import { Container, SectionHead } from '@/components/Section'
import { delay } from '@/lib/cx'
import {
  articleHref,
  asDoc,
  asMedia,
  getArticles,
  getCurrentIssue,
  getIssues,
  getRubrics,
  getSiteChrome,
} from '@/lib/data'
import { formatMonth, pad2, TYPE_LABELS } from '@/lib/format'
import type { Article, Issue, Person, Rubric } from '@/payload-types'

export const dynamic = 'force-dynamic'

// Главная история на весь первый экран: фото слегка следует за мышью,
// при прокрутке уходит вниз и темнеет, заголовок появляется по словам.
function LeadStory({ article }: { article: Article }) {
  const rubric = asDoc<Rubric>(article.rubric)
  const href = articleHref(article)
  return (
    <section
      aria-labelledby="lead-title"
      className="relative h-[calc(100svh-var(--header-h))] min-h-[34rem] overflow-hidden bg-ink text-paper"
    >
      <div className="hero-scroll absolute inset-0">
        <div className="absolute -inset-8" data-depth="-16">
          <div className="hero-zoom absolute inset-0">
            <MediaImage
              media={asMedia(article.heroImage)}
              size="landscape"
              fill
              priority
              sizes="100vw"
            />
          </div>
        </div>
      </div>
      <div className="absolute inset-0 bg-gradient-to-t from-ink/85 via-ink/20 to-ink/5" />

      <Container className="relative flex h-full flex-col justify-end pb-12 lg:pb-16">
        <div className="max-w-6xl" data-depth="7">
          <p className="eyebrow rise flex flex-wrap gap-x-4 text-paper/80" style={delay(150)}>
            {rubric ? <span>{rubric.title}</span> : null}
            <span className="text-champagne">{TYPE_LABELS[article.type]}</span>
          </p>
          <h2 id="lead-title" className="display mt-5 text-[2.9rem] lg:text-[6.6rem]">
            <Link href={href} data-cursor="Читать">
              <SplitWords text={article.title} delay={300} />
            </Link>
          </h2>
          {article.subtitle ? (
            <p
              className="rise mt-6 max-w-2xl font-serif text-xl italic text-paper/80 lg:text-[1.75rem]"
              style={delay(800)}
            >
              {article.subtitle}
            </p>
          ) : null}
          <Link
            href={href}
            className="rise group mt-9 inline-flex items-center gap-5 lg:mt-12"
            style={delay(1000)}
            data-magnetic=""
          >
            <span className="grid h-14 w-14 place-items-center rounded-full border border-paper/45 transition-colors duration-500 group-hover:bg-paper group-hover:text-ink">
              →
            </span>
            <span className="eyebrow">Читать историю</span>
          </Link>
        </div>
      </Container>

      <div
        aria-hidden="true"
        className="rise absolute bottom-8 right-5 hidden flex-col items-center gap-4 lg:right-10 lg:flex"
        style={delay(1400)}
      >
        <span className="eyebrow [writing-mode:vertical-rl] text-paper/60">Листайте</span>
        <span className="scroll-cue h-16 w-px bg-paper/40" />
      </div>
    </section>
  )
}

// Свежие материалы: «журнальная» раскладка - крупная карточка слева,
// две поменьше справа, ниже ещё две со смещением.
const FRESH_COUNT = 5

function Fresh({ articles }: { articles: Article[] }) {
  if (!articles.length) return null
  const [first, second, third, fourth, fifth] = articles
  const small = '(min-width: 1024px) 32vw, (min-width: 640px) 45vw, 90vw'
  return (
    <Container className="pt-24 lg:pt-40">
      <section aria-labelledby="fresh">
        <SectionHead id="fresh" eyebrow="Свежее" title="Новые истории" />
        <div className="grid gap-16 lg:grid-cols-12 lg:gap-x-10">
          <ArticleCard
            article={first}
            index={1}
            variant="hero"
            className="lg:col-span-7"
            sizes="(min-width: 1024px) 55vw, 90vw"
          />
          {second ? (
            <div className="grid gap-16 sm:grid-cols-2 sm:gap-x-6 lg:col-span-4 lg:col-start-9 lg:flex lg:flex-col lg:gap-24 lg:pt-28">
              <ArticleCard
                article={second}
                index={2}
                variant="landscape"
                sizes={small}
                revealDelay={120}
              />
              {third ? (
                <ArticleCard
                  article={third}
                  index={3}
                  variant="landscape"
                  sizes={small}
                  revealDelay={120}
                />
              ) : null}
            </div>
          ) : null}
        </div>
        {fourth ? (
          <div className="mt-16 grid gap-16 sm:grid-cols-2 sm:gap-x-6 lg:mt-32 lg:grid-cols-12 lg:gap-x-10">
            <ArticleCard
              article={fourth}
              index={4}
              className="lg:col-span-4 lg:col-start-2"
              sizes={small}
            />
            {fifth ? (
              <ArticleCard
                article={fifth}
                index={5}
                variant="landscape"
                className="lg:col-span-5 lg:col-start-7 lg:mt-40"
                sizes="(min-width: 1024px) 40vw, (min-width: 640px) 45vw, 90vw"
                revealDelay={120}
              />
            ) : null}
          </div>
        ) : null}
      </section>
    </Container>
  )
}

// Номер: тёмный блок, обложка-поп-арт, выносы с обложки.
function CurrentIssue({ issue }: { issue: Issue }) {
  const person = asDoc<Person>(issue.cover?.person)
  const href = `/issues/${issue.slug}`
  return (
    <section
      aria-labelledby="issue-title"
      className="relative mt-28 overflow-hidden bg-ink py-24 text-paper lg:mt-44 lg:py-36"
    >
      <span
        aria-hidden="true"
        className="display pointer-events-none absolute -right-[3vw] top-[8%] select-none text-[44vw] leading-[0.8] text-paper/[0.045] lg:text-[34vw]"
        data-depth="-26"
      >
        {pad2(issue.number)}
      </span>
      <Container className="relative grid items-center gap-14 lg:grid-cols-12 lg:gap-10">
        <div className="lg:col-span-5 lg:col-start-2" data-reveal="">
          <Link href={href} className="block" data-cursor="Номер">
            <PopCover media={asMedia(issue.cover?.image)} sizes="(min-width: 1024px) 36vw, 90vw" />
          </Link>
          <p className="eyebrow mt-5 hidden text-paper/35 lg:block">Наведите на обложку</p>
        </div>
        <div className="lg:col-span-5 lg:col-start-8">
          <p className="eyebrow text-champagne" data-reveal="">
            Номер {pad2(issue.number)} · {formatMonth(issue.releaseDate)}
          </p>
          <h2
            id="issue-title"
            className="display mt-5 text-[3.6rem] lg:text-[6.4rem]"
            data-reveal=""
            style={delay(80)}
          >
            {issue.title}
          </h2>
          {person ? (
            <p
              className="mt-5 font-serif text-xl italic text-paper/70 lg:text-2xl"
              data-reveal=""
              style={delay(160)}
            >
              На обложке - {person.name}
            </p>
          ) : null}
          {issue.cover?.lines?.length ? (
            <ol className="mt-10 border-t border-paper/15">
              {issue.cover.lines.map((line, i) => (
                <li
                  key={line.id ?? line.text}
                  className="flex gap-5 border-b border-paper/15 py-5"
                  data-reveal=""
                  style={delay(200 + i * 90)}
                >
                  <span className="eyebrow pt-2 text-champagne">{pad2(i + 1)}</span>
                  <span className="font-serif text-[1.6rem] leading-tight lg:text-[1.9rem]">
                    {line.text}
                  </span>
                </li>
              ))}
            </ol>
          ) : null}
          <Link
            href={href}
            data-magnetic=""
            className="eyebrow mt-12 inline-flex items-center gap-4 rounded-full border border-paper/40 px-8 py-4 transition-colors duration-500 hover:bg-paper hover:text-ink"
          >
            Открыть номер →
          </Link>
        </div>
      </Container>
    </section>
  )
}

function RubricSection({
  rubric,
  articles,
  index,
  total,
}: {
  rubric: Rubric
  articles: Article[]
  index: number
  total: number
}) {
  return (
    <Container className="pt-24 lg:pt-36">
      <section aria-labelledby={`rubric-${rubric.id}`}>
        <SectionHead
          id={`rubric-${rubric.id}`}
          eyebrow={`Рубрика ${pad2(index)} / ${pad2(total)}`}
          title={rubric.title}
          description={rubric.description}
          link={{ href: `/${rubric.slug}`, label: 'Все материалы' }}
        />
        <div className="rail lg:mx-0 lg:grid-flow-row lg:auto-cols-auto lg:grid-cols-3 lg:gap-10 lg:overflow-visible lg:px-0">
          {articles.map((article, i) => (
            <ArticleCard
              key={article.id}
              article={article}
              revealDelay={i * 110}
              className={i === 1 ? 'lg:mt-14' : undefined}
            />
          ))}
        </div>
      </section>
    </Container>
  )
}

export default async function HomePage() {
  const [issue, latest, rubrics, { settings }] = await Promise.all([
    getCurrentIssue(),
    getArticles({ limit: 8 }),
    getRubrics(),
    getSiteChrome(),
  ])
  const lead = latest.find((a) => a.type === 'cover_story') ?? latest[0]
  const fresh = latest.filter((a) => a.id !== lead?.id).slice(0, FRESH_COUNT)

  const [previousIssues, rubricSections] = await Promise.all([
    getIssues({ limit: 8, excludeId: issue?.id }),
    Promise.all(
      rubrics.map(async (rubric) => ({
        rubric,
        articles: await getArticles({ where: { rubric: { equals: rubric.id } }, limit: 3 }),
      })),
    ),
  ])
  const sections = rubricSections.filter((s) => s.articles.length > 0)

  const marquee = [
    settings.tagline || 'Журнал о людях, успехе и красивой жизни',
    ...(issue ? [`Номер ${pad2(issue.number)} · ${issue.title}`] : []),
    ...rubrics.map((r) => r.title),
  ]

  return (
    <>
      <h1 className="sr-only">
        {settings.siteName || 'PRIME DIVA'}
        {settings.tagline ? ` - ${settings.tagline}` : null}
      </h1>

      {lead ? <LeadStory article={lead} /> : null}

      <Marquee
        items={marquee}
        className="display border-b border-line py-6 text-[2.1rem] italic lg:py-8 lg:text-[3.4rem]"
      />

      <Fresh articles={fresh} />

      {issue ? <CurrentIssue issue={issue} /> : null}

      {sections.map((section, i) => (
        <RubricSection
          key={section.rubric.id}
          rubric={section.rubric}
          articles={section.articles}
          index={i + 1}
          total={sections.length}
        />
      ))}

      {previousIssues.length > 0 ? (
        <Container className="pt-24 lg:pt-36">
          <section aria-labelledby="previous-issues">
            <SectionHead
              id="previous-issues"
              eyebrow="Архив"
              title="Прошлые номера"
              link={{ href: '/issues', label: 'Все номера' }}
            />
            <div className="rail lg:auto-cols-[calc((100%-7.5rem)/4)] lg:gap-10">
              {previousIssues.map((item, i) => (
                <IssueCard key={item.id} issue={item} revealDelay={i * 90} />
              ))}
            </div>
          </section>
        </Container>
      ) : null}
    </>
  )
}
