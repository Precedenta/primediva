// Отчёт о своей вёрстке материала: ошибки (не сохранится или сломает
// страницу) и замечания. Используют сохранение вёрстки из чата и проверка
// черновика.
import { sanitizeCss } from './css'
import { parseLayoutHtml } from './html'
import { LIMITS } from './rules'

type BlockLike = { id?: string | null; blockType: string }

export type LayoutReport = {
  errors: string[]
  warnings: string[]
  // какие блоки стоят в вёрстке (номера с 1)
  placedBlocks: number[]
  mediaIds: number[]
}

export function layoutReport(
  html: string | null | undefined,
  css: string | null | undefined,
  blocks: BlockLike[],
  existingMedia: Set<number>,
): LayoutReport {
  const parsed = parseLayoutHtml(html)
  const cssResult = sanitizeCss(css)
  const errors = [
    ...parsed.problems.map((p) => `HTML: ${p}`),
    ...cssResult.problems.map((p) => `CSS: ${p}`),
  ]
  const warnings: string[] = []
  if (!html?.trim()) errors.push('HTML пустой - страница будет пустой.')

  const placed = new Set<number>()
  for (const ref of parsed.blockRefs) {
    if (ref.n !== undefined) {
      if (ref.n > blocks.length)
        errors.push(`<pd-block n="${ref.n}">: в материале только ${blocks.length} блоков.`)
      else placed.add(ref.n)
    } else if (ref.id !== undefined) {
      const index = blocks.findIndex((b) => b.id === ref.id)
      if (index < 0) errors.push(`<pd-block id="${ref.id}">: такого блока нет.`)
      else placed.add(index + 1)
    } else {
      const from = ref.from ?? 1
      const to = ref.to ?? blocks.length
      if (from > blocks.length)
        errors.push(`<pd-blocks from="${from}">: в материале только ${blocks.length} блоков.`)
      for (let n = from; n <= Math.min(to, blocks.length); n++) placed.add(n)
    }
  }
  const missing = blocks.map((_, i) => i + 1).filter((n) => !placed.has(n))
  if (missing.length)
    warnings.push(
      `Блоки ${missing.join(', ')} не стоят в вёрстке - их текста на странице не будет. Если так задумано - ` +
        'скажите редакции.',
    )
  for (const id of parsed.mediaIds)
    if (!existingMedia.has(id)) errors.push(`<pd-media id="${id}">: такого фото в медиатеке нет.`)
  if (parsed.ownTextChars > LIMITS.ownTextChars)
    warnings.push(
      `В самой вёрстке много своего текста (${parsed.ownTextChars} знаков). Тексты редакции ставят только ` +
        'метками <pd-block>; в вёрстке - лишь короткие подписи оформления.',
    )
  return {
    errors,
    warnings,
    placedBlocks: [...placed].sort((a, b) => a - b),
    mediaIds: [...new Set(parsed.mediaIds)],
  }
}
