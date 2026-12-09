// Минимальные помощники для текста в формате редактора Lexical (только для демо-данных).

type TextNode = {
  type: 'text'
  version: 1
  text: string
  format: number
  detail: 0
  mode: 'normal'
  style: ''
}

const textNode = (text: string, format = 0): TextNode => ({
  type: 'text',
  version: 1,
  text,
  format,
  detail: 0,
  mode: 'normal',
  style: '',
})

const element = (type: string, children: unknown[], extra: Record<string, unknown> = {}) => ({
  type,
  version: 1,
  direction: 'ltr' as const,
  format: '' as const,
  indent: 0,
  children,
  ...extra,
})

export const p = (text: string) => element('paragraph', [textNode(text)], { textFormat: 0, textStyle: '' })

export const h2 = (text: string) => element('heading', [textNode(text)], { tag: 'h2' })

// Абзац со ссылкой посередине: before + [linkText](url) + after.
export const pWithLink = (before: string, linkText: string, url: string, after: string) =>
  element(
    'paragraph',
    [
      textNode(before),
      element('link', [textNode(linkText)], {
        version: 3,
        fields: { linkType: 'custom', url, newTab: true },
      }),
      textNode(after),
    ],
    { textFormat: 0, textStyle: '' },
  )

export function doc(...children: ReturnType<typeof element>[]) {
  return {
    root: {
      type: 'root',
      version: 1,
      direction: 'ltr' as const,
      format: '' as const,
      indent: 0,
      children,
    },
  }
}
