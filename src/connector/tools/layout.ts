// Своя вёрстка материала из чата: справочник, чтение и сохранение HTML и
// CSS. Сохраняется черновиком; на сайт - после publish. Всё, что не прошло
// проверку, не сохраняется: чат получает список ошибок и исправляет.
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import { z } from 'zod'

import { layoutReport } from '@/lib/customLayout/report'
import {
  EFFECTS,
  HTML_TAGS,
  LIMITS,
  PAGE_VARIABLES,
  PD_TAGS,
  SVG_TAGS,
  TAG_ATTRS,
} from '@/lib/customLayout/rules'
import type { Article } from '@/payload-types'

import { resolveId, run, type ToolContext } from '../refs'
import { previewLinks } from './lifecycle'

const ref = z.union([z.number().int().positive(), z.string().min(1)])

export const LAYOUT_GUIDE = {
  idea:
    'Своя вёрстка - HTML и CSS страницы материала вместо обычного шаблона сайта. Шапка и подвал сайта остаются; ' +
    'пометку «Реклама» и строку маркировки сайт выводит сам. Вёрстка - mobile-first: основной трафик с телефонов.',
  texts:
    'Тексты редакции НЕ перепечатывать. Блоки содержания ставятся метками <pd-block n="…"> / <pd-blocks from to>, ' +
    'заголовок, лид и прочее - метками <pd-title>, <pd-lead>… Сайт выводит их как есть. В самой вёрстке - только ' +
    'короткие подписи оформления («Листайте», «Глава I»). Нужен новый текст - сначала в блоки (update_article), с ' +
    'согласия редакции.',
  workflow: [
    'get_layout - блоки материала по номерам, текущие HTML и CSS.',
    'Фото - list_items (collection=media) или загрузить (upload_photo / import_photo_from_url); в вёрстке - <pd-media id>.',
    'set_layout - сохранить черновик; ошибки исправить и повторить.',
    'check_draft - проверка; share_link - редакции посмотреть на телефоне и компьютере. Сам страницу ты не видишь - спроси, что поправить.',
    'publish - только по прямой просьбе.',
  ],
  site_tags: Object.fromEntries(Object.entries(PD_TAGS).map(([tag, spec]) => [tag, spec.about])),
  html: {
    elements: [...HTML_TAGS].join(', '),
    svg: `${[...SVG_TAGS].join(', ')} - простые фигуры для украшений`,
    attributes:
      'Везде: class, id, style, title, lang, dir, role, hidden, aria-*, data-*. ' +
      Object.entries(TAG_ATTRS)
        .map(([tag, attrs]) => `${tag}: ${attrs.join(', ')}`)
        .join('; ') +
      '. Ссылки: https://, /адрес, #якорь, mailto:, tel:.',
    forbidden:
      '<script>, обработчики on*, <style> (CSS - отдельным полем), <img> (только <pd-media>), <iframe>/<video> ' +
      '(только <pd-video>), формы, внешние адреса.',
  },
  css: {
    scope:
      'Все правила действуют только внутри вёрстки: селекторы получают приставку .pd-layout; html, body и :root ' +
      'означают саму вёрстку. Можно: @media, @supports, @container, @keyframes, @starting-style, вложенные правила (&).',
    forbidden:
      '@import, @font-face, url() кроме фото медиатеки (url(/api/media/file/…)), image-set(), внешние адреса.',
    box:
      'Вёрстка - в коробке (contain: layout paint): position: fixed считается от неё, лишнее по краям обрезается. ' +
      'Липкие элементы (position: sticky) работают. Индикатор прочтения - sticky-полоса с transform: scaleX(var(--page-progress)).',
    motion:
      'Анимации - CSS (transition, @keyframes, animation-timeline там, где поддерживается). При настройке ' +
      '«уменьшить движение» сайт сам выключает анимации.',
    variables: PAGE_VARIABLES,
  },
  effects: EFFECTS,
  limits: `HTML до ${LIMITS.htmlChars} символов, CSS до ${LIMITS.cssChars}.`,
  example: {
    html:
      '<header class="cover" data-scroll><pd-media id="12" size="landscape" priority="true" class="cover-img">' +
      '</pd-media><pd-title class="title"></pd-title><pd-lead class="lead"></pd-lead></header>\n' +
      '<section class="body" data-reveal=""><pd-blocks from="1" to="3" variant="bare"></pd-blocks></section>\n' +
      '<section class="quote"><pd-block n="4" variant="bare"></pd-block></section>',
    css:
      '.cover { position: relative; height: calc(100svh - var(--header-h)); overflow: hidden; }\n' +
      '.cover-img { position: absolute; inset: 0; width: 100%; height: 100%; object-fit: cover; ' +
      'transform: translateY(calc((var(--progress, .5) - .5) * 20%)); }\n' +
      '.title { position: relative; font: 400 clamp(3rem, 10vw, 8rem)/.95 var(--font-serif); }\n' +
      '.body { max-width: 40rem; margin: 0 auto; font: 1.3rem/1.6 var(--font-serif); }\n' +
      '@media (min-width: 1024px) { .quote { padding: 8rem 10vw; } }',
  },
}

// какие из фото <pd-media id> в вёрстке есть в медиатеке
export async function existingMedia(ctx: ToolContext, html: string | null | undefined) {
  const ids = [...(html ?? '').matchAll(/<pd-media[^>]*\sid\s*=\s*["']?(\d+)/gi)].map((m) =>
    Number(m[1]),
  )
  if (!ids.length) return new Set<number>()
  const { docs } = await ctx.payload.find({
    collection: 'media',
    where: { id: { in: [...new Set(ids)] } },
    limit: 200,
    depth: 0,
    select: {},
    user: ctx.user,
    overrideAccess: false,
  })
  return new Set(docs.map((d) => d.id))
}

export function registerLayoutTools(server: McpServer, ctx: ToolContext) {
  const asUser = { user: ctx.user, overrideAccess: false } as const

  server.registerTool(
    'layout_guide',
    {
      title: 'Справочник: своя вёрстка',
      description:
        'Как верстать материал самому (HTML и CSS): метки сайта для текстов, фото и видео, разрешённые элементы, ' +
        'эффекты, переменные, ограничения, пример. Прочитай перед первой вёрсткой.',
      inputSchema: {},
      annotations: { readOnlyHint: true },
    },
    () => run(async () => LAYOUT_GUIDE),
  )

  server.registerTool(
    'get_layout',
    {
      title: 'Открыть вёрстку материала',
      description:
        'Режим оформления материала (standard - шаблон сайта, custom - своя вёрстка), текущие HTML и CSS и блоки ' +
        'содержания по номерам (для меток <pd-block n>): тип, id и начало текста.',
      inputSchema: { id: ref.describe('id или адрес материала') },
      annotations: { readOnlyHint: true },
    },
    ({ id }) =>
      run(async () => {
        const article = (await ctx.payload.findByID({
          collection: 'articles',
          id: await resolveId(ctx, 'articles', id),
          draft: true,
          depth: 0,
          ...asUser,
        })) as Article
        return {
          id: article.id,
          title: article.title,
          mode: article.layoutMode ?? 'standard',
          html: article.customLayout?.html ?? '',
          css: article.customLayout?.css ?? '',
          hero_image_id: typeof article.heroImage === 'number' ? article.heroImage : null,
          blocks: (article.content ?? []).map((block, i) => ({
            n: i + 1,
            id: block.id,
            type: block.blockType,
            starts_with: blockStart(block),
          })),
        }
      }),
  )

  server.registerTool(
    'set_layout',
    {
      title: 'Сохранить вёрстку материала',
      description:
        'Сохранить свою вёрстку (HTML и CSS) черновиком и/или переключить режим: custom - своя вёрстка, ' +
        'standard - обычный шаблон сайта (HTML и CSS при этом сохраняются). Передавай html и css целиком. ' +
        'Если есть ошибки - ничего не сохраняется, приходит их список. На сайте изменится после publish. ' +
        'Правила - layout_guide.',
      inputSchema: {
        id: ref.describe('id или адрес материала'),
        mode: z.enum(['custom', 'standard']).optional().describe('по умолчанию custom'),
        html: z.string().max(LIMITS.htmlChars).optional(),
        css: z.string().max(LIMITS.cssChars).optional(),
      },
      annotations: { destructiveHint: false, idempotentHint: true },
    },
    ({ id, mode, html, css }) =>
      run(async () => {
        const docId = await resolveId(ctx, 'articles', id)
        const current = (await ctx.payload.findByID({
          collection: 'articles',
          id: docId,
          draft: true,
          depth: 0,
          ...asUser,
        })) as Article
        const nextMode = mode ?? 'custom'
        const nextHtml = html ?? current.customLayout?.html ?? ''
        const nextCss = css ?? current.customLayout?.css ?? ''
        const report =
          nextMode === 'custom'
            ? layoutReport(
                nextHtml,
                nextCss,
                current.content ?? [],
                await existingMedia(ctx, nextHtml),
              )
            : { errors: [], warnings: [], placedBlocks: [], mediaIds: [] }
        if (report.errors.length) {
          throw new Error(
            `Не сохранено - исправьте и пришлите снова:\n${report.errors.map((e) => `- ${e}`).join('\n')}`,
          )
        }
        await ctx.payload.update({
          collection: 'articles',
          id: docId,
          data: { layoutMode: nextMode, customLayout: { html: nextHtml, css: nextCss } },
          draft: true,
          depth: 0,
          ...asUser,
        })
        return {
          message:
            nextMode === 'custom'
              ? 'Своя вёрстка сохранена черновиком. Дайте редакции share_link и спросите, что поправить.'
              : 'Включено обычное оформление сайта (черновиком). Своя вёрстка сохранена и может быть возвращена.',
          warnings: report.warnings,
          placed_blocks: report.placedBlocks,
          ...(await previewLinks(ctx, 'articles', docId).catch(() => ({}))),
        }
      }),
  )
}

function blockStart(block: NonNullable<Article['content']>[number]): string | null {
  const plain = (value: unknown): string => {
    const parts: string[] = []
    const walk = (node: unknown) => {
      if (!node || typeof node !== 'object') return
      const n = node as { text?: string; children?: unknown[]; root?: unknown }
      if (typeof n.text === 'string') parts.push(n.text)
      if (n.root) walk(n.root)
      n.children?.forEach(walk)
    }
    walk(value)
    return parts.join(' ')
  }
  const text =
    block.blockType === 'text'
      ? plain(block.body)
      : block.blockType === 'qa'
        ? block.question
        : block.blockType === 'quote'
          ? block.text
          : block.blockType === 'video'
            ? block.url
            : block.blockType === 'gallery'
              ? `${block.images.length} фото`
              : null
  if (!text) return null
  const clean = text.replace(/\s+/g, ' ').trim()
  return clean.length > 90 ? `${clean.slice(0, 90)}…` : clean
}
