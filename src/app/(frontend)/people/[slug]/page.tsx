import type { Metadata } from 'next'
import { notFound } from 'next/navigation'

import { ArticleGrid } from '@/components/ArticleCard'
import { SplitWords } from '@/components/fx/SplitWords'
import { MediaImage } from '@/components/MediaImage'
import { Container, SectionHead } from '@/components/Section'
import { delay } from '@/lib/cx'
import { asMedia, getArticles, getPersonBySlug } from '@/lib/data'
import { pluralRu } from '@/lib/format'

export const dynamic = 'force-dynamic'

type Props = { params: Promise<{ slug: string }> }

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const person = await getPersonBySlug((await params).slug)
  return person ? { title: person.name, description: person.description ?? undefined } : {}
}

export default async function PersonPage({ params }: Props) {
  const person = await getPersonBySlug((await params).slug)
  if (!person) notFound()

  const articles = await getArticles({ where: { people: { in: [person.id] } }, limit: 30 })
  const photo = asMedia(person.photo)

  return (
    <Container className="pt-10 lg:pt-20">
      <header className="grid items-center gap-12 lg:grid-cols-12 lg:gap-10">
        {photo ? (
          <div className="rise lg:col-span-5" style={delay(200)}>
            <div className="frame aspect-[4/5]" data-tilt="">
              <MediaImage
                media={photo}
                size="portrait"
                fill
                priority
                sizes="(min-width: 1024px) 40vw, 90vw"
              />
              <span className="tilt-shine" />
            </div>
          </div>
        ) : null}
        <div className={photo ? 'lg:col-span-6 lg:col-start-7' : 'lg:col-span-10'}>
          <p className="eyebrow rise text-accent" style={delay(100)}>
            Персона
          </p>
          <h1 className="display mt-5 text-[3.8rem] lg:text-[7.5rem]">
            <SplitWords text={person.name} delay={250} />
          </h1>
          {person.description ? (
            <p
              className="rise mt-6 max-w-xl font-serif text-xl italic leading-snug text-muted lg:text-[1.75rem]"
              style={delay(600)}
            >
              {person.description}
            </p>
          ) : null}
          {person.socials?.length ? (
            <ul className="rise mt-10 flex flex-wrap gap-x-8 gap-y-3" style={delay(750)}>
              {person.socials.map((social) => (
                <li key={social.id ?? social.url}>
                  <a
                    href={social.url}
                    rel="noopener noreferrer"
                    className="eyebrow link-line py-1"
                    data-magnetic=""
                  >
                    {social.label}&nbsp;↗
                  </a>
                </li>
              ))}
            </ul>
          ) : null}
        </div>
      </header>

      <section aria-labelledby="person-articles" className="pt-28 lg:pt-44">
        <SectionHead
          id="person-articles"
          eyebrow={`${articles.length} ${pluralRu(articles.length, ['материал', 'материала', 'материалов'])}`}
          title="В журнале"
        />
        <ArticleGrid articles={articles} startIndex={1} />
      </section>
    </Container>
  )
}
