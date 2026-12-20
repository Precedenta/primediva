// CSS своей вёрстки: разбирается postcss и собирается заново, поэтому
// «выйти» за пределы вёрстки или подгрузить что-то извне нельзя.
// - Все правила действуют только внутри вёрстки (селекторы получают
//   приставку .pd-layout; html, body и :root означают саму вёрстку).
// - Внешние адреса запрещены: url() - только фото из медиатеки
//   (/api/media/file/…), без @import, @font-face, image-set() и т. п.
// - Имена анимаций (@keyframes) получают приставку, чтобы не задеть
//   анимации сайта.
import postcss, {
  type AtRule,
  type ChildNode,
  type Declaration,
  type Root,
  type Rule,
} from 'postcss'

import { LIMITS } from './rules'

export const LAYOUT_SCOPE = '.pd-layout'

const ALLOWED_AT_RULES = new Set(['media', 'supports', 'keyframes', 'container', 'starting-style'])
// Внутри этих at-правил правила тоже получают приставку.
const CONDITIONAL = new Set(['media', 'supports', 'container', 'starting-style'])

const FORBIDDEN_PROPS = new Set(['behavior', '-moz-binding'])
const RESOURCE_FUNCTIONS = new Set([
  'url',
  'image-set',
  '-webkit-image-set',
  'src',
  'cross-fade',
  '-webkit-cross-fade',
  'element',
  '-moz-element',
  'image',
])
const MEDIA_URL = /^\/api\/media\/file\/[A-Za-z0-9._%-]+$/

// Экранирование в CSS (\75 rl( = url( ) - раскрыть перед проверкой.
export function decodeCssEscapes(value: string): string {
  return value
    .replace(/\\([0-9a-fA-F]{1,6})\s?/g, (_, hex: string) => {
      const code = parseInt(hex, 16)
      return code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : '\uFFFD'
    })
    .replace(/\\(.)/g, '$1')
}

// Проверка одного свойства: null - можно, иначе - почему нельзя.
export function declarationProblem(prop: string, value: string): string | null {
  const name = prop.trim().toLowerCase()
  if (FORBIDDEN_PROPS.has(name)) return `свойство ${name} запрещено`
  if (value.length > 4000) return `слишком длинное значение у ${name}`
  const decoded = decodeCssEscapes(value).toLowerCase()
  if (/expression\s*\(|javascript:|vbscript:/.test(decoded))
    return `в ${name} - запрещённое выражение`
  for (const match of decoded.matchAll(/([a-z-]+)\s*\(/g)) {
    const fn = match[1]
    if (!RESOURCE_FUNCTIONS.has(fn)) continue
    if (fn !== 'url')
      return `${fn}() в ${name}: внешние картинки и файлы нельзя, фото - через <pd-media>`
  }
  for (const match of decoded.matchAll(/url\(\s*(['"]?)([^'")]*)\1\s*\)/g)) {
    if (!MEDIA_URL.test(match[2].trim()))
      return `url() в ${name}: можно только фото из медиатеки (/api/media/file/…), внешние адреса нельзя`
  }
  // url( без закрывающей скобки или с хитрой записью
  if (
    (decoded.match(/url\(/g) ?? []).length !==
    (decoded.match(/url\(\s*(['"]?)[^'")]*\1\s*\)/g) ?? []).length
  )
    return `url() в ${name} записан непонятно`
  return null
}

// Селектор внутри вёрстки.
export function scopeSelector(selector: string, scope = LAYOUT_SCOPE): string {
  let rest = selector.trim()
  let matched = false
  // приклеено ли продолжение к html/body/:root (body.dark) или через пробел (body .x)
  let compound = false
  for (;;) {
    const match = /^(?:html|body|:root)(?=$|[\s.#:[>+~])/i.exec(rest)
    if (!match) break
    matched = true
    rest = rest.slice(match[0].length)
    const space = /^\s+/.exec(rest)
    compound = !space
    if (space) rest = rest.slice(space[0].length)
  }
  if (!matched) return `${scope} ${rest}`
  // html, body, :root -> сама вёрстка
  if (!rest) return scope
  return compound ? `${scope}${rest}` : `${scope} ${rest}`
}

export type CssResult = { css: string; problems: string[] }

export function sanitizeCss(input: string | null | undefined, scope = LAYOUT_SCOPE): CssResult {
  const problems: string[] = []
  const source = input ?? ''
  if (!source.trim()) return { css: '', problems }
  if (source.length > LIMITS.cssChars) {
    return { css: '', problems: [`CSS длиннее ${LIMITS.cssChars} символов`] }
  }
  let root: Root
  try {
    root = postcss.parse(source)
  } catch (error) {
    const e = error as { reason?: string; line?: number }
    return {
      css: '',
      problems: [`CSS не разобрать: ${e.reason ?? 'ошибка'} (строка ${e.line ?? '?'})`],
    }
  }

  // имена анимаций - с приставкой
  const keyframes = new Map<string, string>()
  root.walkAtRules(/keyframes$/i, (rule) => {
    const name = rule.params.trim()
    if (/^[A-Za-z_][\w-]{0,60}$/.test(name)) keyframes.set(name, `pd-${name}`)
  })

  const problem = (text: string, node: ChildNode) => {
    const line = node.source?.start?.line
    problems.push(line ? `${text} (строка ${line})` : text)
  }

  root.walk((node) => {
    if (node.type === 'comment') {
      node.remove()
      return
    }
    if (node.type === 'atrule') {
      const at = node as AtRule
      const name = at.name.toLowerCase().replace(/^-webkit-/, '')
      if (!ALLOWED_AT_RULES.has(name)) {
        problem(
          `@${at.name} нельзя (можно: @media, @supports, @container, @keyframes, @starting-style)`,
          at,
        )
        at.remove()
        return
      }
      if (name === 'keyframes') {
        const renamed = keyframes.get(at.params.trim())
        if (!renamed) {
          problem(`имя анимации «${at.params}» - только латиница, цифры, дефис`, at)
          at.remove()
          return
        }
        at.name = 'keyframes'
        at.params = renamed
      } else if (/url\(|;|[{}]/i.test(decodeCssEscapes(at.params))) {
        problem(`непонятное условие @${at.name}`, at)
        at.remove()
      }
      return
    }
    if (node.type === 'rule') {
      const rule = node as Rule
      const parent = rule.parent
      const inKeyframes = parent?.type === 'atrule' && /keyframes$/i.test((parent as AtRule).name)
      if (inKeyframes) {
        const ok = rule.selectors.every((s) => /^(from|to|\d{1,3}(\.\d+)?%)$/i.test(s.trim()))
        if (!ok) {
          problem(`в @keyframes только from, to и проценты`, rule)
          rule.remove()
        }
        return
      }
      const topLevel =
        parent?.type === 'root' ||
        (parent?.type === 'atrule' && CONDITIONAL.has((parent as AtRule).name.toLowerCase()))
      // вложенные правила (CSS nesting) относятся к родителю - приставка не нужна
      if (topLevel) rule.selectors = rule.selectors.map((s) => scopeSelector(s, scope))
      return
    }
    if (node.type === 'decl') {
      const decl = node as Declaration
      const why = declarationProblem(decl.prop, decl.value)
      if (why) {
        problem(why, decl)
        decl.remove()
        return
      }
      const prop = decl.prop.toLowerCase()
      if (keyframes.size && (prop === 'animation' || prop === 'animation-name')) {
        decl.value = decl.value.replace(/[A-Za-z_][\w-]*/g, (word) => keyframes.get(word) ?? word)
      }
    }
  })

  // </style> в тексте CSS закрыл бы тег - экранируем
  const css = root.toString().replace(/<\//g, '<\\/')
  return { css, problems: problems.slice(0, LIMITS.problems) }
}

// Свойства из атрибута style: разбор и проверка. Возвращает объект для
// React (camelCase, переменные --x как есть).
export function parseInlineStyle(value: string): {
  style: Record<string, string>
  problems: string[]
} {
  const style: Record<string, string> = {}
  const problems: string[] = []
  let root: Root
  try {
    root = postcss.parse(`x{${value}}`)
  } catch {
    return { style, problems: ['style не разобрать'] }
  }
  const rule = root.first
  if (root.nodes.length !== 1 || rule?.type !== 'rule')
    return { style, problems: ['style не разобрать'] }
  for (const node of (rule as Rule).nodes) {
    if (node.type !== 'decl') {
      problems.push('в style только свойства')
      continue
    }
    const why = declarationProblem(node.prop, node.value)
    if (why) {
      problems.push(why)
      continue
    }
    const prop = node.prop.trim()
    const key = prop.startsWith('--')
      ? prop
      : prop
          .toLowerCase()
          .replace(
            /^-(webkit|moz|ms)-/,
            (_, vendor: string) => `${vendor[0].toUpperCase()}${vendor.slice(1)}-`,
          )
          .replace(/-([a-z])/g, (_, c: string) => c.toUpperCase())
    // !important в атрибуте style React не поддерживает - отбрасываем
    style[key] = node.value
  }
  return { style, problems }
}
