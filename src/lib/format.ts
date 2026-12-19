// Подписи, даты и время чтения для страниц сайта.
import type { Article } from '@/payload-types'

export const TYPE_LABELS: Record<Article['type'], string> = {
  cover_story: 'Главная история',
  interview: 'Интервью',
  feature: 'Статья',
  topical: 'Злободневное',
  partner: 'Партнёрский материал',
}

const MSK = 'Europe/Moscow'

// «8 декабря 2026 г.» -> «8 декабря 2026»: в журнальных подписях «г.» лишнее.
const noYearMark = (s: string) => s.replace(/\s*г\.$/, '')

export function formatDate(date: string | null | undefined): string | null {
  if (!date) return null
  return noYearMark(
    new Intl.DateTimeFormat('ru-RU', {
      day: 'numeric',
      month: 'long',
      year: 'numeric',
      timeZone: MSK,
    }).format(new Date(date)),
  )
}

// «21 декабря, 14:30» по Москве
export function formatDateTime(date: string | number | Date): string {
  return new Intl.DateTimeFormat('ru-RU', {
    day: 'numeric',
    month: 'long',
    hour: '2-digit',
    minute: '2-digit',
    timeZone: MSK,
  }).format(new Date(date))
}

// «декабрь 2026»
export function formatMonth(date: string | null | undefined): string {
  if (!date) return ''
  return noYearMark(
    new Intl.DateTimeFormat('ru-RU', { month: 'long', year: 'numeric', timeZone: MSK }).format(
      new Date(date),
    ),
  )
}

// pluralRu(5, ['минута', 'минуты', 'минут']) -> 'минут'
export function pluralRu(n: number, forms: readonly [string, string, string]): string {
  const abs = Math.abs(n) % 100
  const last = abs % 10
  if (abs > 10 && abs < 20) return forms[2]
  if (last === 1) return forms[0]
  if (last >= 2 && last <= 4) return forms[1]
  return forms[2]
}

// Номер в две цифры: 1 -> «01».
export const pad2 = (n: number) => String(n).padStart(2, '0')

// --- время чтения ---

type Node = { text?: unknown; children?: unknown }

function collectText(node: unknown, out: string[]) {
  if (!node || typeof node !== 'object') return
  const { text, children } = node as Node
  if (typeof text === 'string') out.push(text)
  if (Array.isArray(children)) for (const child of children) collectText(child, out)
}

function richTextWords(value: unknown): string[] {
  const out: string[] = []
  if (value && typeof value === 'object' && 'root' in value)
    collectText((value as { root: unknown }).root, out)
  return out
}

// Русский текст читают примерно со скоростью 180 слов в минуту.
const WORDS_PER_MINUTE = 180

export function readingMinutes(
  blocks: Article['content'] | null | undefined,
  extra: (string | null | undefined)[] = [],
) {
  const parts: string[] = extra.filter((s): s is string => Boolean(s))
  for (const block of blocks ?? []) {
    if (block.blockType === 'text') parts.push(...richTextWords(block.body))
    if (block.blockType === 'qa') parts.push(block.question, ...richTextWords(block.answer))
    if (block.blockType === 'quote') parts.push(block.text)
  }
  const words = parts.join(' ').split(/\s+/).filter(Boolean).length
  return words === 0 ? 0 : Math.max(1, Math.round(words / WORDS_PER_MINUTE))
}

export function readingTimeLabel(minutes: number): string | null {
  if (!minutes) return null
  return `${minutes} ${pluralRu(minutes, ['минута', 'минуты', 'минут'])} чтения`
}
