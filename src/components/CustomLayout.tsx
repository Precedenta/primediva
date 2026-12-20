// Своя вёрстка материала: дерево из проверенного HTML (src/lib/customLayout)
// превращается в элементы React. Тексты редакции ставятся метками
// <pd-block> как есть - вёрстка меняет оформление, но не текст.
import Link from 'next/link'
import { createElement, Fragment, type ReactNode } from 'react'

import { withErid } from '@/lib/adMarking'
import type { LayoutNode } from '@/lib/customLayout/html'
import { asDoc, asMedia } from '@/lib/data'
import { formatDate, readingTimeLabel, TYPE_LABELS } from '@/lib/format'
import type { Article, Media, Person, Rubric } from '@/payload-types'

import { Blocks } from './Blocks'
import { MediaImage } from './MediaImage'
import { RichText } from './RichText'
import { VideoEmbed } from './VideoEmbed'

type Block = NonNullable<Article['content']>[number]
type SizeName = keyof NonNullable<Media['sizes']>

export type LayoutData = {
  article: Article
  rubric: Rubric | null
  minutes: number
  media: Map<number, Media>
  erid: string | null
}

// Блок без оформления сайта: только разметка с классами pd-*.
function BareBlock({ block, erid }: { block: Block; erid: string | null }) {
  switch (block.blockType) {
    case 'text':
      return <RichText data={block.body} erid={erid} bare className="pd-text" />
    case 'qa':
      return (
        <div className="pd-qa">
          <p className="pd-q">{block.question}</p>
          <RichText data={block.answer} erid={erid} bare className="pd-a" />
        </div>
      )
    case 'quote':
      return (
        <blockquote className="pd-quote">
          <p>{block.text}</p>
          {block.author ? <footer className="pd-quote-author">{block.author}</footer> : null}
        </blockquote>
      )
    case 'image': {
      const media = asMedia(block.image)
      const caption = block.caption || media?.caption
      const photographer = block.photographer || media?.photographer
      return (
        <figure className="pd-figure">
          <MediaImage media={media} size="large" sizes="100vw" />
          {caption || photographer ? (
            <figcaption>
              {caption ? <span className="pd-caption">{caption}</span> : null}
              {photographer ? <span className="pd-photographer">Фото: {photographer}</span> : null}
            </figcaption>
          ) : null}
        </figure>
      )
    }
    case 'gallery':
      return (
        <div className="pd-gallery">
          {block.images.map((item, i) => {
            const media = asMedia(item.image)
            const caption = item.caption || media?.caption
            return (
              <figure key={item.id ?? i} className="pd-figure">
                <MediaImage media={media} size="portrait" sizes="(min-width: 768px) 50vw, 100vw" />
                {caption || media?.photographer ? (
                  <figcaption>
                    {caption ? <span className="pd-caption">{caption}</span> : null}
                    {media?.photographer ? (
                      <span className="pd-photographer">Фото: {media.photographer}</span>
                    ) : null}
                  </figcaption>
                ) : null}
              </figure>
            )
          })}
        </div>
      )
    case 'video':
      return <VideoEmbed url={block.url} caption={block.caption} />
    case 'divider':
      return <hr className="pd-divider" />
    default:
      return null
  }
}

function renderBlocks(
  blocks: Block[],
  variant: string | undefined,
  className: string | undefined,
  erid: string | null,
) {
  if (!blocks.length) return null
  if (variant === 'bare') {
    const content = blocks.map((block, i) => (
      <BareBlock key={block.id ?? i} block={block} erid={erid} />
    ))
    return className ? <div className={className}>{content}</div> : <>{content}</>
  }
  const styled = <Blocks blocks={blocks} erid={erid} />
  return className ? <div className={className}>{styled}</div> : styled
}

function renderPd(node: Extract<LayoutNode, { kind: 'pd' }>, data: LayoutData, key: number) {
  const { article, rubric, minutes, media, erid } = data
  const { attrs } = node
  const className = attrs.class || undefined
  const as = (fallback: string) => attrs.as || fallback
  const text = (fallback: string, value: ReactNode) =>
    value ? createElement(as(fallback), { key, className }, value) : null
  const blocks = article.content ?? []

  switch (node.tag) {
    case 'pd-title':
      return text('h1', article.title)
    case 'pd-subtitle':
      return text('p', article.subtitle)
    case 'pd-lead':
      return text('p', article.lead)
    case 'pd-type':
      return text('span', TYPE_LABELS[article.type])
    case 'pd-date':
      return text('span', formatDate(article.publishedAt))
    case 'pd-reading-time':
      return text('span', readingTimeLabel(minutes))
    case 'pd-rubric':
      return rubric
        ? createElement(
            as('span'),
            { key, className },
            <Link href={`/${rubric.slug}`}>{rubric.title}</Link>,
          )
        : null
    case 'pd-block': {
      const n = attrs.n ? Number(attrs.n) : undefined
      const block = n ? blocks[n - 1] : blocks.find((b) => b.id === attrs.id)
      return block ? (
        <Fragment key={key}>{renderBlocks([block], attrs.variant, className, erid)}</Fragment>
      ) : null
    }
    case 'pd-blocks': {
      const from = Number(attrs.from || 1)
      const to = attrs.to ? Number(attrs.to) : blocks.length
      return (
        <Fragment key={key}>
          {renderBlocks(blocks.slice(from - 1, to), attrs.variant, className, erid)}
        </Fragment>
      )
    }
    case 'pd-media': {
      const doc = media.get(Number(attrs.id))
      if (!doc) return null
      const size = attrs.size && attrs.size !== 'original' ? (attrs.size as SizeName) : undefined
      return (
        <MediaImage
          key={key}
          media={attrs.alt ? { ...doc, alt: attrs.alt } : doc}
          size={attrs.size ? size : 'large'}
          sizes={attrs.sizes || '100vw'}
          priority={attrs.priority === 'true'}
          className={className}
        />
      )
    }
    case 'pd-video':
      return (
        <div key={key} className={className}>
          <VideoEmbed url={attrs.url} />
        </div>
      )
    case 'pd-credits':
      return article.credits?.length ? (
        <dl key={key} className={className}>
          {article.credits.map((credit, i) => (
            <Fragment key={credit.id ?? i}>
              <dt className="pd-credit-role">{credit.role}</dt>
              <dd className="pd-credit-name">{credit.name}</dd>
            </Fragment>
          ))}
        </dl>
      ) : null
    case 'pd-people': {
      const people = (article.people ?? [])
        .map((p) => asDoc<Person>(p))
        .filter((p): p is Person => Boolean(p))
      return people.length ? (
        <ul key={key} className={className}>
          {people.map((person) => (
            <li key={person.id}>
              <Link href={`/people/${person.slug}`}>{person.name}</Link>
            </li>
          ))}
        </ul>
      ) : null
    }
    default:
      return null
  }
}

function renderNodes(nodes: LayoutNode[], data: LayoutData): ReactNode[] {
  return nodes.map((node, key) => {
    if (node.kind === 'text') return node.text
    if (node.kind === 'pd') return renderPd(node, data, key)
    const { class: className, href, target, ...rest } = node.attrs
    const props: Record<string, unknown> = { key, ...rest }
    if (className) props.className = className
    if (node.style) props.style = node.style
    if (node.tag === 'a' && href) {
      const external = /^https?:/.test(href)
      props.href = external ? withErid(href, data.erid) : href
      if (target) props.target = target
      if (external) props.rel = `${data.erid ? 'sponsored ' : ''}noopener noreferrer`
    }
    if ('hidden' in rest) props.hidden = true
    if ('reversed' in rest) props.reversed = true
    if ('datetime' in rest) {
      props.dateTime = rest.datetime
      delete props.datetime
    }
    return createElement(node.tag, props, ...renderNodes(node.children, data))
  })
}

export function CustomLayout({
  nodes,
  css,
  data,
}: {
  nodes: LayoutNode[]
  css: string
  data: LayoutData
}) {
  return (
    <div className="pd-layout" data-layout="custom">
      {/* CSS прошёл разбор и проверку (sanitizeCss): только внутри вёрстки, без внешних адресов */}
      {css ? <style dangerouslySetInnerHTML={{ __html: css }} /> : null}
      {renderNodes(nodes, data)}
    </div>
  )
}
