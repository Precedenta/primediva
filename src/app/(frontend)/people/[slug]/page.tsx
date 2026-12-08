import type { Metadata } from 'next'
import { notFound } from 'next/navigation'

import { ArticleGrid } from '@/components/ArticleCard'
import { MediaImage } from '@/components/MediaImage'
import { asMedia, getArticles, getPersonBySlug } from '@/lib/data'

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
    <div className="mx-auto max-w-7xl px-5 py-10">
      <header className="grid items-center gap-8 md:grid-cols-[minmax(0,320px)_1fr]">
        {photo ? (
          <div className="relative aspect-[4/5] w-full max-w-xs overflow-hidden bg-neutral-200">
            <MediaImage media={photo} size="portrait" fill priority sizes="320px" />
          </div>
        ) : null}
        <div>
          <h1 className="font-serif text-5xl leading-tight">{person.name}</h1>
          {person.description ? <p className="mt-4 max-w-2xl text-lg text-neutral-700">{person.description}</p> : null}
          {person.socials?.length ? (
            <ul className="mt-6 flex flex-wrap gap-4 text-sm uppercase tracking-widest">
              {person.socials.map((social) => (
                <li key={social.id ?? social.url}>
                  <a href={social.url} rel="noopener noreferrer" className="hover:underline">
                    {social.label}
                  </a>
                </li>
              ))}
            </ul>
          ) : null}
        </div>
      </header>

      <section aria-labelledby="person-articles" className="mt-16">
        <h2 id="person-articles" className="mb-8 text-sm uppercase tracking-widest">
          Материалы
        </h2>
        <ArticleGrid articles={articles} />
      </section>
    </div>
  )
}
