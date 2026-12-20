// HTML своей вёрстки: разбирается htmlparser2 в дерево и проверяется по
// списку разрешённого (rules.ts). На страницу попадает только это дерево -
// как элементы React, без вставки «сырого» HTML.
import { parseDocument } from 'htmlparser2'

import { parseInlineStyle } from './css'
import {
  GLOBAL_ATTRS,
  HTML_TAGS,
  LIMITS,
  MEDIA_SIZES,
  PD_TAGS,
  RESERVED_IDS,
  SVG_ATTRS,
  SVG_TAGS,
  TAG_ATTRS,
  VOID_TAGS,
} from './rules'

// Типы узлов - из самого разборщика (domhandler напрямую не подключаем).
type ChildNode = ReturnType<typeof parseDocument>['children'][number]
type Element = Extract<ChildNode, { attribs: Record<string, string> }>

export type LayoutNode =
  | { kind: 'text'; text: string }
  | {
      kind: 'element'
      tag: string
      svg: boolean
      attrs: Record<string, string>
      style: Record<string, string> | null
      children: LayoutNode[]
    }
  | { kind: 'pd'; tag: string; attrs: Record<string, string> }

export type ParsedLayout = {
  nodes: LayoutNode[]
  problems: string[]
  // что использовано: для проверки черновика
  mediaIds: number[]
  blockRefs: { n?: number; id?: string; from?: number; to?: number }[]
  ownTextChars: number
}

const SAFE_TARGET = new Set(['_blank', '_self'])
const AS_TAGS = new Set(['h1', 'h2', 'h3', 'h4', 'p', 'div', 'span'])

export function safeHref(value: string): string | null {
  const href = value.trim()
  if (!href || href.length > 2000) return null
  if (href.startsWith('#')) return /^#[\w-]*$/.test(href) ? href : null
  if (href.startsWith('/')) return href.startsWith('//') || href.includes('\\') ? null : href
  try {
    const url = new URL(href)
    return ['https:', 'http:', 'mailto:', 'tel:'].includes(url.protocol) ? url.toString() : null
  } catch {
    return null
  }
}

const positiveInt = (value: string | undefined, digits = 4) =>
  value && new RegExp(`^\\d{1,${digits}}$`).test(value.trim()) && Number(value) > 0
    ? Number(value)
    : undefined

export function parseLayoutHtml(input: string | null | undefined): ParsedLayout {
  const result: ParsedLayout = {
    nodes: [],
    problems: [],
    mediaIds: [],
    blockRefs: [],
    ownTextChars: 0,
  }
  const source = input ?? ''
  if (source.length > LIMITS.htmlChars) {
    result.problems.push(`HTML длиннее ${LIMITS.htmlChars} символов`)
    return result
  }
  const problems = new Set<string>()
  const problem = (text: string) => {
    if (problems.size < LIMITS.problems) problems.add(text)
  }
  let count = 0

  const doc = parseDocument(source, {
    lowerCaseTags: true,
    lowerCaseAttributeNames: true,
    recognizeSelfClosing: true,
    decodeEntities: true,
  })

  const attrsOf = (el: Element, svg: boolean) => {
    const attrs: Record<string, string> = {}
    let style: Record<string, string> | null = null
    const allowed = TAG_ATTRS[el.name] ?? []
    for (const [rawName, rawValue] of Object.entries(el.attribs)) {
      const name = rawName.toLowerCase()
      const value = rawValue ?? ''
      if (name.startsWith('on')) {
        problem(`<${el.name} ${name}>: обработчики событий (JavaScript) нельзя`)
        continue
      }
      if (value.length > 4000) {
        problem(`<${el.name} ${name}>: слишком длинное значение`)
        continue
      }
      if (name === 'style') {
        const parsed = parseInlineStyle(value)
        parsed.problems.forEach((p) => problem(`<${el.name} style>: ${p}`))
        style = parsed.style
        continue
      }
      if (name === 'id') {
        if (!/^[A-Za-z][\w-]{0,60}$/.test(value) || RESERVED_IDS.has(value)) {
          problem(`<${el.name} id="${value}">: такой id нельзя`)
          continue
        }
        attrs.id = value
        continue
      }
      if (name === 'href' && el.name === 'a') {
        const href = safeHref(value)
        if (!href)
          problem(
            `<a href="${value.slice(0, 80)}">: ссылка должна быть https://, /адрес, #якорь, mailto: или tel:`,
          )
        else attrs.href = href
        continue
      }
      if (name === 'target' && el.name === 'a') {
        if (SAFE_TARGET.has(value)) attrs.target = value
        continue
      }
      if (/^data-[a-z0-9-]{1,40}$/.test(name) || /^aria-[a-z]{2,30}$/.test(name)) {
        attrs[name] = value
        continue
      }
      if (GLOBAL_ATTRS.has(name) || allowed.includes(name)) {
        attrs[name] = value
        continue
      }
      if (svg && name in SVG_ATTRS) {
        attrs[SVG_ATTRS[name]] = value
        continue
      }
      problem(`<${el.name} ${name}>: такой атрибут нельзя`)
    }
    return { attrs, style }
  }

  const pdNode = (el: Element): LayoutNode | null => {
    const spec = PD_TAGS[el.name]
    const attrs: Record<string, string> = {}
    for (const [name, value] of Object.entries(el.attribs)) {
      if (spec.attrs.includes(name)) attrs[name] = (value ?? '').trim()
      else problem(`<${el.name} ${name}>: такой атрибут нельзя (можно: ${spec.attrs.join(', ')})`)
    }
    if (el.children.some((c) => c.type === 'tag' || (c.type === 'text' && c.data.trim())))
      problem(`<${el.name}>: внутрь меток ничего не пишут - их содержимое ставит сайт`)
    if (attrs.as && !AS_TAGS.has(attrs.as)) {
      problem(`<${el.name} as="${attrs.as}">: можно h1, h2, h3, h4, p, div, span`)
      delete attrs.as
    }
    switch (el.name) {
      case 'pd-block': {
        const n = positiveInt(attrs.n)
        if (!n && !attrs.id) {
          problem('<pd-block>: нужен n (номер блока с 1) или id блока')
          return null
        }
        result.blockRefs.push(n ? { n } : { id: attrs.id })
        break
      }
      case 'pd-blocks': {
        const from = positiveInt(attrs.from) ?? 1
        const to = positiveInt(attrs.to)
        if (to && to < from) {
          problem(`<pd-blocks from="${from}" to="${to}">: to меньше from`)
          return null
        }
        result.blockRefs.push({ from, to })
        break
      }
      case 'pd-media': {
        const id = positiveInt(attrs.id, 9)
        if (!id) {
          problem('<pd-media>: нужен id фото из медиатеки')
          return null
        }
        if (attrs.size && !MEDIA_SIZES.includes(attrs.size)) {
          problem(`<pd-media size="${attrs.size}">: можно ${MEDIA_SIZES.join(', ')}`)
          delete attrs.size
        }
        if (attrs.sizes && !/^[\w\s(),.:%-]{1,200}$/.test(attrs.sizes)) {
          problem('<pd-media sizes>: непонятная запись')
          delete attrs.sizes
        }
        result.mediaIds.push(id)
        break
      }
      case 'pd-video':
        if (!attrs.url) {
          problem('<pd-video>: нужен url ролика')
          return null
        }
        break
    }
    return { kind: 'pd', tag: el.name, attrs }
  }

  const walk = (nodes: ChildNode[], depth: number, inSvg: boolean): LayoutNode[] => {
    const out: LayoutNode[] = []
    for (const node of nodes) {
      if (++count > LIMITS.nodes) {
        problem(`слишком много элементов (больше ${LIMITS.nodes})`)
        break
      }
      if (node.type === 'text') {
        if (inSvg) continue
        out.push({ kind: 'text', text: node.data })
        result.ownTextChars += node.data.replace(/\s+/g, '').length
        continue
      }
      if (node.type === 'comment' || node.type === 'directive') continue
      if (node.type === 'cdata') continue
      if (node.type !== 'tag' && node.type !== 'script' && node.type !== 'style') continue
      const el = node as Element
      if (depth > LIMITS.depth) {
        problem(`слишком глубокая вложенность (больше ${LIMITS.depth})`)
        continue
      }
      if (el.name === 'script') {
        problem(
          '<script>: JavaScript в вёрстке нельзя - эффекты через data-reveal, data-scroll и CSS',
        )
        continue
      }
      if (el.name === 'style') {
        problem('<style>: стили пишут отдельно, в поле CSS')
        continue
      }
      if (el.name in PD_TAGS) {
        const pd = pdNode(el)
        if (pd) out.push(pd)
        continue
      }
      const svg = inSvg || el.name === 'svg'
      const known = svg ? SVG_TAGS.has(el.name) : HTML_TAGS.has(el.name)
      if (!known) {
        problem(
          el.name === 'img'
            ? '<img>: фото ставят меткой <pd-media id="…">'
            : el.name === 'iframe' || el.name === 'video'
              ? `<${el.name}>: видео ставят меткой <pd-video url="…">`
              : `<${el.name}>: такой элемент нельзя`,
        )
        // содержимое неизвестного элемента не теряем - кроме опасных
        if (
          ![
            'iframe',
            'object',
            'embed',
            'form',
            'template',
            'noscript',
            'textarea',
            'title',
          ].includes(el.name)
        )
          out.push(...walk(el.children, depth + 1, inSvg))
        continue
      }
      const { attrs, style } = attrsOf(el, svg)
      out.push({
        kind: 'element',
        tag: el.name,
        svg,
        attrs,
        style,
        children: VOID_TAGS.has(el.name) ? [] : walk(el.children, depth + 1, svg),
      })
    }
    return out
  }

  result.nodes = walk(doc.children, 0, false)
  result.problems = [...problems]
  return result
}
