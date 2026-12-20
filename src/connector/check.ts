// Проверка черновика перед публикацией: то, что чат не видит глазами, -
// маркировка рекламы, alt и файлы фото, пустые блоки, ссылки. Ничего не
// меняет. Ошибки (errors) мешают публикации или ломают страницу,
// замечания (warnings) - на усмотрение редакции.
import { access } from 'node:fs/promises'
import path from 'node:path'

import { MEDIA_DIR } from '@/collections/Media'
import { getAdMarkingErrors } from '@/lib/adMarking'
import { layoutReport } from '@/lib/customLayout/report'
import { parseVideoUrl } from '@/lib/video'
import type { Article, Issue, Media, Page } from '@/payload-types'

import { checkPublicUrl, outboundGet, SafeNetError } from './net'

export type Problem = { where: string; message: string }
export type CheckReport = { errors: Problem[]; warnings: Problem[]; links_checked: number }

const LINK_LIMIT = 25
const LINK_TIMEOUT_MS = 6000
// фото на первом экране уже этого будет мутным на большом мониторе
const HERO_MIN_WIDTH = 1600

type Block = NonNullable<Article['content']>[number] | NonNullable<Page['content']>[number]

// --- Текст редактора (Lexical): ссылки и пустота -----------------------------

type LexicalNode = {
  type?: string
  text?: string
  children?: LexicalNode[]
  fields?: { linkType?: string; url?: string; doc?: unknown }
  url?: string
}

function walk(value: unknown, visit: (node: LexicalNode) => void) {
  const root = (value as { root?: LexicalNode } | null)?.root
  const stack: LexicalNode[] = root ? [root] : []
  while (stack.length) {
    const node = stack.pop() as LexicalNode
    visit(node)
    // в обратном порядке: обход идёт по тексту сверху вниз
    if (Array.isArray(node.children)) stack.push(...[...node.children].reverse())
  }
}

export function richTextIsEmpty(value: unknown): boolean {
  let text = ''
  walk(value, (node) => {
    if (typeof node.text === 'string') text += node.text
  })
  return text.trim().length === 0
}

export function richTextLinks(value: unknown): string[] {
  const links: string[] = []
  walk(value, (node) => {
    if (node.type !== 'link' && node.type !== 'autolink') return
    if (node.fields?.linkType === 'internal') return
    const url = node.fields?.url ?? node.url
    if (typeof url === 'string') links.push(url.trim())
  })
  return links
}

// --- Фото ---------------------------------------------------------------------

const asMedia = (value: unknown): Media | null =>
  value && typeof value === 'object' ? (value as Media) : null

async function fileExists(media: Media): Promise<boolean> {
  if (!media.filename) return false
  try {
    await access(path.join(MEDIA_DIR, media.filename))
    return true
  } catch {
    return false
  }
}

async function checkMedia(
  report: CheckReport,
  where: string,
  value: unknown,
  { required = false, minWidth = 0 }: { required?: boolean; minWidth?: number } = {},
) {
  const media = asMedia(value)
  if (!media) {
    if (typeof value === 'number')
      report.errors.push({ where, message: `Фото #${value} не найдено в медиатеке.` })
    else if (required) report.errors.push({ where, message: 'Не выбрано фото.' })
    return
  }
  if (!media.alt?.trim())
    report.warnings.push({ where, message: `У фото #${media.id} нет alt (описания для незрячих).` })
  if (!(await fileExists(media)))
    report.errors.push({
      where,
      message: `Файл фото #${media.id} не найден на сервере - на странице будет пустое место. Загрузите фото заново.`,
    })
  if (minWidth && media.width && media.width < minWidth)
    report.warnings.push({
      where,
      message: `Фото #${media.id} узкое (${media.width} px): на весь экран будет мутным, лучше от ${minWidth} px.`,
    })
}

// --- Ссылки -------------------------------------------------------------------

type LinkResult = { url: string; problem: string | null }

async function probe(raw: string): Promise<LinkResult> {
  let url: URL
  try {
    url = new URL(raw)
  } catch {
    return { url: raw, problem: 'неверная ссылка' }
  }
  if (url.protocol === 'mailto:' || url.protocol === 'tel:') return { url: raw, problem: null }
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), LINK_TIMEOUT_MS)
  try {
    for (let redirects = 0; redirects <= 5; redirects++) {
      // http проверяем как есть (о нём отдельное замечание); внутренние адреса - нет
      checkPublicUrl(url, { allowHttp: true })
      let response = await outboundGet(url, { signal: controller.signal, method: 'HEAD' })
      // некоторые сайты не отвечают на HEAD - спросим обычным запросом
      if (response.statusCode === 405 || response.statusCode === 501) {
        response.resume()
        response = await outboundGet(url, { signal: controller.signal })
      }
      response.destroy()
      const status = response.statusCode ?? 0
      if (status >= 300 && status < 400 && response.headers.location) {
        url = new URL(response.headers.location, url)
        continue
      }
      if (status === 404 || status === 410) return { url: raw, problem: 'страница не найдена' }
      if (status >= 500) return { url: raw, problem: `сайт отвечает ошибкой ${status}` }
      // 401/403/429 - сайт есть, просто не пускает роботов
      return { url: raw, problem: null }
    }
    return { url: raw, problem: 'слишком много переадресаций' }
  } catch (error) {
    if (controller.signal.aborted) return { url: raw, problem: 'сайт не ответил за 6 секунд' }
    if (error instanceof SafeNetError || (error as Error)?.cause instanceof SafeNetError)
      return { url: raw, problem: 'ссылка ведёт на внутренний адрес' }
    const code = (error as { code?: string })?.code
    if (code === 'ENOTFOUND') return { url: raw, problem: 'такого сайта нет' }
    return { url: raw, problem: 'не открывается' }
  } finally {
    clearTimeout(timer)
  }
}

async function checkLinks(report: CheckReport, links: { where: string; url: string }[]) {
  const unique = new Map<string, string>()
  for (const { where, url } of links) {
    if (!url) {
      report.errors.push({ where, message: 'Пустая ссылка.' })
      continue
    }
    if (url.startsWith('/') || url.startsWith('#')) continue
    if (url.startsWith('http://'))
      report.warnings.push({ where, message: `Ссылка без https: ${url}` })
    if (!unique.has(url)) unique.set(url, where)
  }
  const toCheck = [...unique.entries()].slice(0, LINK_LIMIT)
  if (unique.size > LINK_LIMIT)
    report.warnings.push({
      where: 'ссылки',
      message: `Ссылок много (${unique.size}) - проверены первые ${LINK_LIMIT}.`,
    })
  const results = await Promise.all(toCheck.map(([url]) => probe(url)))
  results.forEach((result, index) => {
    if (result.problem)
      report.warnings.push({
        where: toCheck[index][1],
        message: `Ссылка ${result.url}: ${result.problem}.`,
      })
  })
  report.links_checked = toCheck.length
}

// --- Блоки --------------------------------------------------------------------

async function checkBlocks(
  report: CheckReport,
  blocks: Block[] | null | undefined,
  links: { where: string; url: string }[],
) {
  if (!blocks?.length) {
    report.warnings.push({ where: 'content', message: 'В документе нет ни одного блока.' })
    return
  }
  for (const [index, block] of blocks.entries()) {
    const where = `content[${index}] (${block.blockType})`
    switch (block.blockType) {
      case 'text':
        if (richTextIsEmpty(block.body))
          report.warnings.push({ where, message: 'Пустой текстовый блок.' })
        for (const url of richTextLinks(block.body)) links.push({ where, url })
        break
      case 'qa':
        if (!block.question?.trim()) report.warnings.push({ where, message: 'Пустой вопрос.' })
        if (richTextIsEmpty(block.answer)) report.warnings.push({ where, message: 'Пустой ответ.' })
        for (const url of richTextLinks(block.answer)) links.push({ where, url })
        break
      case 'quote':
        if (!block.text?.trim()) report.warnings.push({ where, message: 'Пустая цитата.' })
        break
      case 'image':
        await checkMedia(report, where, block.image, { required: true })
        break
      case 'gallery':
        for (const [i, item] of (block.images ?? []).entries())
          await checkMedia(report, `${where}, фото ${i + 1}`, item.image, { required: true })
        break
      case 'video':
        if (!parseVideoUrl(block.url))
          report.errors.push({
            where,
            message: 'Ссылка на видео не распознана: нужен VK Видео, Rutube или YouTube.',
          })
        break
    }
  }
}

// --- Документы ----------------------------------------------------------------

const emptyReport = (): CheckReport => ({ errors: [], warnings: [], links_checked: 0 })

export async function checkArticle(
  article: Article,
  // какие из фото <pd-media id> вёрстки есть в медиатеке
  findMedia: (html: string) => Promise<Set<number>> = async () => new Set(),
): Promise<CheckReport> {
  const report = emptyReport()
  if (article.layoutMode === 'custom') {
    const html = article.customLayout?.html ?? ''
    const layout = layoutReport(
      html,
      article.customLayout?.css,
      article.content ?? [],
      await findMedia(html),
    )
    for (const message of layout.errors) report.errors.push({ where: 'своя вёрстка', message })
    for (const message of layout.warnings) report.warnings.push({ where: 'своя вёрстка', message })
  }
  for (const error of getAdMarkingErrors(article))
    report.errors.push({ where: error.path, message: error.message })
  if (!article.rubric)
    report.errors.push({
      where: 'rubric',
      message: 'Не указана рубрика - у материала нет адреса на сайте.',
    })
  if (!article.lead?.trim())
    report.warnings.push({
      where: 'lead',
      message: 'Нет лида: он нужен для карточек и поисковиков.',
    })
  if (article.heroImage) {
    await checkMedia(report, 'hero_image', article.heroImage, { minWidth: HERO_MIN_WIDTH })
  } else {
    report.warnings.push({ where: 'hero_image', message: 'Нет главного фото.' })
  }
  if (article.socialImage) await checkMedia(report, 'social_image', article.socialImage)
  if (article.issue && article.issueOrder == null)
    report.warnings.push({
      where: 'issue_order',
      message: 'Материал в номере, но порядок в номере не указан.',
    })
  if (article.type === 'interview' && !(article.content ?? []).some((b) => b.blockType === 'qa'))
    report.warnings.push({
      where: 'content',
      message: 'Интервью без блоков «вопрос - ответ».',
    })
  const links: { where: string; url: string }[] = []
  await checkBlocks(report, article.content, links)
  await checkLinks(report, links)
  return report
}

export async function checkPage(page: Page): Promise<CheckReport> {
  const report = emptyReport()
  const links: { where: string; url: string }[] = []
  await checkBlocks(report, page.content, links)
  await checkLinks(report, links)
  return report
}

export async function checkIssue(
  issue: Issue,
  articles: { total: number; published: number },
): Promise<CheckReport> {
  const report = emptyReport()
  await checkMedia(report, 'cover_image', issue.cover?.image, { required: true })
  if (!issue.cover?.person)
    report.warnings.push({ where: 'cover_person', message: 'Не указана героиня обложки.' })
  if (articles.total === 0)
    report.warnings.push({ where: 'articles', message: 'В номере пока нет материалов.' })
  else if (articles.published < articles.total)
    report.warnings.push({
      where: 'articles',
      message: `Опубликовано ${articles.published} из ${articles.total} материалов номера - остальные на сайте не появятся, пока их не опубликуют.`,
    })
  return report
}
