import Link from 'next/link'
import type { CSSProperties } from 'react'

import type { Issue, Media } from '@/payload-types'
import { cx, delay } from '@/lib/cx'
import { asMedia } from '@/lib/data'
import { formatMonth } from '@/lib/format'

import { MediaImage } from './MediaImage'

export const formatIssueDate = formatMonth

// Четыре «оттиска» обложки: тёмный и светлый тон каждого.
const POP_TONES = [
  { hi: '#e8d3b0', lo: '#3a2418' },
  { hi: '#d9a7a0', lo: '#4a0f1a' },
  { hi: '#c9d2c2', lo: '#1e2a26' },
  { hi: '#efe6d6', lo: '#2b2530' },
]

// Обложка номера. При наведении мыши превращается в поп-арт:
// четыре отпечатка в разных тонах, как шелкография.
export function PopCover({
  media,
  priority,
  sizes,
  className,
}: {
  media: Media | null
  priority?: boolean
  sizes: string
  className?: string
}) {
  return (
    <div
      className={cx(
        'pop frame relative aspect-[4/5] shadow-[0_40px_80px_-40px_rgb(23_19_15/0.55)]',
        className,
      )}
      data-tilt=""
    >
      <MediaImage media={media} size="portrait" fill priority={priority} sizes={sizes} />
      <div className="pop-grid" aria-hidden="true">
        {POP_TONES.map((tone, i) => (
          <div
            key={i}
            className="pop-cell"
            style={{ '--i': i, '--hi': tone.hi, '--lo': tone.lo } as CSSProperties}
          >
            {media ? (
              <MediaImage media={{ ...media, alt: '' }} size="portrait" fill sizes={sizes} />
            ) : null}
          </div>
        ))}
      </div>
      <span className="tilt-shine" />
    </div>
  )
}

export function IssueCard({ issue, revealDelay = 0 }: { issue: Issue; revealDelay?: number }) {
  return (
    <Link
      href={`/issues/${issue.slug}`}
      className="group block"
      data-cursor="Открыть"
      data-reveal=""
      style={delay(revealDelay)}
    >
      <div
        className="frame frame-zoom aspect-[4/5] shadow-[0_30px_60px_-36px_rgb(23_19_15/0.5)]"
        data-tilt=""
      >
        <MediaImage
          media={asMedia(issue.cover?.image)}
          size="portrait"
          fill
          sizes="(min-width: 1024px) 25vw, 50vw"
        />
        <span className="tilt-shine" />
      </div>
      <p className="eyebrow mt-5 text-muted">
        №&nbsp;{issue.number} · {formatMonth(issue.releaseDate)}
      </p>
      <p className="display mt-2 text-[1.8rem]">
        <span className="group-link-line">{issue.title}</span>
      </p>
    </Link>
  )
}
