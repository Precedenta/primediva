import type { DefaultNodeTypes, SerializedLinkNode } from '@payloadcms/richtext-lexical'
import type { SerializedEditorState } from '@payloadcms/richtext-lexical/lexical'
import {
  type JSXConvertersFunction,
  LinkJSXConverter,
  RichText as LexicalRichText,
} from '@payloadcms/richtext-lexical/react'

import { withErid } from '@/lib/adMarking'

type Slugged = { slug?: string | null; rubric?: unknown }

function internalDocToHref({ linkNode }: { linkNode: SerializedLinkNode }): string {
  const doc = linkNode.fields.doc
  if (!doc || typeof doc.value !== 'object' || !doc.value) return '/'
  const value = doc.value as Slugged
  switch (doc.relationTo) {
    case 'articles': {
      const rubric = value.rubric as Slugged | undefined
      return rubric && typeof rubric === 'object' ? `/${rubric.slug}/${value.slug}` : '/'
    }
    case 'pages':
    case 'rubrics':
      return `/${value.slug}`
    case 'people':
      return `/people/${value.slug}`
    case 'issues':
      return `/issues/${value.slug}`
    default:
      return '/'
  }
}

// erid - для рекламных материалов: внешние ссылки получают параметр erid
// (TZ.md, раздел 2) и rel="sponsored".
function makeConverters(erid?: string | null): JSXConvertersFunction<DefaultNodeTypes> {
  return ({ defaultConverters }) => {
    const links = LinkJSXConverter({ internalDocToHref })
    if (!erid) return { ...defaultConverters, ...links }
    return {
      ...defaultConverters,
      ...links,
      link: ({ node, nodesToJSX }) => {
        const isInternal = node.fields.linkType === 'internal'
        const href = isInternal ? internalDocToHref({ linkNode: node }) : withErid(node.fields.url ?? '#', erid)
        const rel = isInternal ? undefined : `sponsored${node.fields.newTab ? ' noopener noreferrer' : ''}`
        return (
          <a href={href} rel={rel} target={node.fields.newTab ? '_blank' : undefined}>
            {nodesToJSX({ nodes: node.children })}
          </a>
        )
      },
    }
  }
}

type Props = {
  data: SerializedEditorState | null | undefined
  className?: string
  erid?: string | null
  // без оформления сайта (класса rich-text) - для своей вёрстки
  bare?: boolean
}

export function RichText({ data, className, erid, bare }: Props) {
  if (!data) return null
  return (
    <LexicalRichText
      data={data}
      converters={makeConverters(erid)}
      className={[bare ? null : 'rich-text', className].filter(Boolean).join(' ')}
      disableContainer={false}
    />
  )
}
