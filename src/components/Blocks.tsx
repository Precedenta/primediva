import type { Article } from '@/payload-types'
import { cx } from '@/lib/cx'
import { asMedia } from '@/lib/data'

import { Frame } from './Frame'
import { MediaImage } from './MediaImage'
import { RichText } from './RichText'
import { VideoEmbed } from './VideoEmbed'

type Block = NonNullable<Article['content']>[number]

function Credit({
  caption,
  photographer,
}: {
  caption?: string | null
  photographer?: string | null
}) {
  if (!caption && !photographer) return null
  return (
    <figcaption className="mt-3 flex flex-wrap gap-x-4 gap-y-1 font-sans text-sm text-muted">
      {caption ? <span>{caption}</span> : null}
      {photographer ? (
        <span className="eyebrow pt-[0.15rem] text-[0.625rem]">Фото: {photographer}</span>
      ) : null}
    </figcaption>
  )
}

// Блоки материала. Тексты выводятся как есть: оформление меняется,
// содержание - никогда.
export function Blocks({
  blocks,
  erid,
  dropCap,
}: {
  blocks: Block[] | null | undefined
  erid?: string | null
  // буквица в первом абзаце
  dropCap?: boolean
}) {
  if (!blocks?.length) return null
  return (
    <div
      className={cx('article-body', dropCap && blocks[0]?.blockType === 'text' && 'has-dropcap')}
    >
      {blocks.map((block, index) => {
        const key = block.id ?? `${block.blockType}-${index}`
        switch (block.blockType) {
          case 'text':
            return <RichText key={key} data={block.body} erid={erid} />
          case 'qa':
            return (
              <div key={key} className="my-10">
                <p className="relative pl-6 font-sans text-[1.0625rem] font-semibold leading-snug text-ink md:text-lg">
                  <span
                    aria-hidden="true"
                    className="absolute left-0 top-[0.7em] h-px w-3 bg-accent"
                  />
                  {block.question}
                </p>
                <RichText data={block.answer} erid={erid} className="mt-1" />
              </div>
            )
          case 'quote':
            return (
              <blockquote key={key} className="breakout my-20 text-center md:my-28" data-reveal="">
                <span
                  aria-hidden="true"
                  className="display block text-[5rem] leading-[0.5] text-accent md:text-[7rem]"
                >
                  «
                </span>
                <p className="display mx-auto mt-6 max-w-4xl text-[2.2rem] italic text-ink md:text-[3.6rem]">
                  {block.text}
                </p>
                {block.author ? (
                  <footer className="eyebrow mt-8 text-muted">{block.author}</footer>
                ) : null}
              </blockquote>
            )
          case 'image': {
            const media = asMedia(block.image)
            const ratio = media?.width && media?.height ? media.width / media.height : 1.5
            return (
              <figure key={key} className="breakout my-14 md:my-20">
                <Frame reveal parallax ratio={ratio} className="w-full">
                  <MediaImage
                    media={media}
                    size="large"
                    fill
                    sizes="(min-width: 1120px) 1120px, 100vw"
                  />
                </Frame>
                <Credit
                  caption={block.caption || media?.caption}
                  photographer={block.photographer || media?.photographer}
                />
              </figure>
            )
          }
          case 'gallery':
            return (
              <div
                key={key}
                className="breakout my-14 grid grid-cols-1 gap-6 sm:grid-cols-2 md:my-20 md:gap-10"
              >
                {block.images.map((item, i) => {
                  const media = asMedia(item.image)
                  return (
                    <figure key={item.id ?? i} className={i % 2 === 1 ? 'sm:mt-24' : undefined}>
                      <Frame reveal parallax delay={i * 120} className="aspect-[4/5]">
                        <MediaImage
                          media={media}
                          size="portrait"
                          fill
                          sizes="(min-width: 1120px) 540px, (min-width: 640px) 50vw, 100vw"
                        />
                      </Frame>
                      <Credit
                        caption={item.caption || media?.caption}
                        photographer={media?.photographer}
                      />
                    </figure>
                  )
                })}
              </div>
            )
          case 'video':
            return (
              <div key={key} className="breakout my-14 md:my-20" data-reveal="">
                <VideoEmbed url={block.url} caption={block.caption} />
              </div>
            )
          case 'divider':
            return (
              <div
                key={key}
                aria-hidden="true"
                className="my-16 flex items-center justify-center gap-4 text-accent"
              >
                <span className="h-px w-16 bg-line" />
                <span className="text-[0.6rem]">◆</span>
                <span className="h-px w-16 bg-line" />
              </div>
            )
          default:
            return null
        }
      })}
    </div>
  )
}
