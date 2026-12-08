import Link from 'next/link'

import type { Issue, Person } from '@/payload-types'
import { asDoc, asMedia } from '@/lib/data'

import { MediaImage } from './MediaImage'

export function formatIssueDate(date: string | null | undefined): string {
  if (!date) return ''
  return new Intl.DateTimeFormat('ru-RU', { month: 'long', year: 'numeric', timeZone: 'Europe/Moscow' }).format(
    new Date(date),
  )
}

// Большая обложка номера с выносами.
export function IssueCover({ issue, priority, linked = true }: { issue: Issue; priority?: boolean; linked?: boolean }) {
  const person = asDoc<Person>(issue.cover?.person)
  const cover = (
    <div className="grid items-center gap-8 md:grid-cols-2">
      <div className="relative aspect-[4/5] w-full overflow-hidden bg-neutral-200">
        <MediaImage
          media={asMedia(issue.cover?.image)}
          size="portrait"
          fill
          priority={priority}
          sizes="(min-width: 768px) 50vw, 100vw"
        />
      </div>
      <div>
        <p className="text-sm uppercase tracking-widest text-neutral-500">
          Номер {issue.number} · {formatIssueDate(issue.releaseDate)}
        </p>
        <h2 className="mt-3 font-serif text-5xl leading-none md:text-7xl">{issue.title}</h2>
        {person ? <p className="mt-4 text-lg">На обложке: {person.name}</p> : null}
        {issue.cover?.lines?.length ? (
          <ul className="mt-8 space-y-4 border-t border-neutral-900 pt-6">
            {issue.cover.lines.map((line) => (
              <li key={line.id ?? line.text} className="font-serif text-2xl leading-snug">
                {line.text}
              </li>
            ))}
          </ul>
        ) : null}
      </div>
    </div>
  )
  return linked ? (
    <Link href={`/issues/${issue.slug}`} className="block">
      {cover}
    </Link>
  ) : (
    cover
  )
}

export function IssueCard({ issue }: { issue: Issue }) {
  return (
    <Link href={`/issues/${issue.slug}`} className="group block">
      <div className="relative aspect-[4/5] overflow-hidden bg-neutral-200">
        <MediaImage media={asMedia(issue.cover?.image)} size="portrait" fill sizes="(min-width: 1024px) 25vw, 50vw" />
      </div>
      <p className="mt-3 font-serif text-xl group-hover:underline">{issue.title}</p>
      <p className="text-sm text-neutral-500">Номер {issue.number}</p>
    </Link>
  )
}
