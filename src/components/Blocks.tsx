import type { Article } from '@/payload-types'
import { asMedia } from '@/lib/data'

import { MediaImage } from './MediaImage'
import { RichText } from './RichText'
import { VideoEmbed } from './VideoEmbed'

type Block = NonNullable<Article['content']>[number]

function Credit({ caption, photographer }: { caption?: string | null; photographer?: string | null }) {
  if (!caption && !photographer) return null
  return (
    <figcaption className="mt-2 text-sm text-neutral-600">
      {caption}
      {caption && photographer ? ' ' : null}
      {photographer ? <span className="text-neutral-500">Фото: {photographer}</span> : null}
    </figcaption>
  )
}

export function Blocks({ blocks, erid }: { blocks: Block[] | null | undefined; erid?: string | null }) {
  if (!blocks?.length) return null
  return (
    <div className="article-body">
      {blocks.map((block, index) => {
        const key = block.id ?? `${block.blockType}-${index}`
        switch (block.blockType) {
          case 'text':
            return <RichText key={key} data={block.body} erid={erid} />
          case 'qa':
            return (
              <div key={key} className="my-8">
                <p className="font-sans text-lg font-semibold leading-snug">{block.question}</p>
                <RichText data={block.answer} erid={erid} className="mt-3" />
              </div>
            )
          case 'quote':
            return (
              <blockquote key={key} className="my-12 border-y border-neutral-900 py-8 text-center">
                <p className="font-serif text-3xl leading-tight md:text-4xl">«{block.text}»</p>
                {block.author ? <footer className="mt-4 text-sm uppercase tracking-widest">{block.author}</footer> : null}
              </blockquote>
            )
          case 'image': {
            const media = asMedia(block.image)
            return (
              <figure key={key} className="my-10">
                <MediaImage media={media} size="large" sizes="(min-width: 768px) 720px, 100vw" className="h-auto w-full" />
                <Credit
                  caption={block.caption || media?.caption}
                  photographer={block.photographer || media?.photographer}
                />
              </figure>
            )
          }
          case 'gallery':
            return (
              <div key={key} className="my-10 grid grid-cols-1 gap-4 sm:grid-cols-2">
                {block.images.map((item, i) => {
                  const media = asMedia(item.image)
                  return (
                    <figure key={item.id ?? i}>
                      <MediaImage media={media} size="portrait" sizes="(min-width: 640px) 50vw, 100vw" className="h-auto w-full" />
                      <Credit caption={item.caption || media?.caption} photographer={media?.photographer} />
                    </figure>
                  )
                })}
              </div>
            )
          case 'video':
            return <VideoEmbed key={key} url={block.url} caption={block.caption} />
          case 'divider':
            return (
              <hr key={key} className="mx-auto my-12 w-24 border-neutral-900" />
            )
          default:
            return null
        }
      })}
    </div>
  )
}
