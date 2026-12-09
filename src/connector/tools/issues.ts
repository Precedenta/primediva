// Инструменты для номеров журнала и статических страниц.
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import { z } from 'zod'

import type { Issue, Page, Person, Rubric } from '@/payload-types'

import { blockInput, blocksToChat, chatToBlocks, mediaSummary } from '../content'
import { adminUrl, idOf, previewUrl, refOf, resolveId, run, type ToolContext } from '../refs'
import { publicationStatus, publishedIds } from './articles'

const ref = z.union([z.number().int().positive(), z.string().min(1)])
const mediaRef = z.number().int().positive()

export const PAGE_BLOCKS = ['text', 'quote', 'image', 'gallery', 'video', 'divider'] as const

async function issueForChat(ctx: ToolContext, issue: Issue, mainPublished: boolean) {
  const status = publicationStatus(issue._status, mainPublished)
  const person = refOf<Person>(issue.cover?.person as number | Person | null)
  const { docs: articles } = await ctx.payload.find({
    collection: 'articles',
    where: { issue: { equals: issue.id } },
    draft: true,
    sort: 'issueOrder',
    limit: 100,
    depth: 1,
    select: { title: true, slug: true, rubric: true, issueOrder: true, _status: true },
    populate: { rubrics: { title: true, slug: true } },
    user: ctx.user,
    overrideAccess: false,
  })
  const live = await publishedIds(
    ctx,
    'articles',
    articles.map((a) => a.id),
  )
  const path = `/issues/${issue.slug}`
  return {
    id: issue.id,
    status,
    in_trash: Boolean(issue.deletedAt),
    title: issue.title,
    number: issue.number,
    slug: issue.slug,
    release_date: issue.releaseDate,
    cover: {
      image: mediaSummary(issue.cover?.image),
      person: person ? { id: person.id, name: person.name } : null,
      lines: (issue.cover?.lines ?? []).map((line) => line.text),
    },
    articles: articles.map((a) => ({
      id: a.id,
      title: a.title,
      rubric: refOf<Rubric>(a.rubric as number | Rubric)?.title ?? null,
      issue_order: a.issueOrder ?? null,
      status: publicationStatus(a._status, live.has(a.id)),
    })),
    links: {
      site: status !== 'draft' ? `${ctx.origin}${path}` : null,
      preview: previewUrl(ctx, path),
      admin: adminUrl(ctx, 'issues', issue.id),
    },
  }
}

async function pageForChat(ctx: ToolContext, page: Page, mainPublished: boolean) {
  const status = publicationStatus(page._status, mainPublished)
  const path = `/${page.slug}`
  return {
    id: page.id,
    status,
    in_trash: Boolean(page.deletedAt),
    title: page.title,
    slug: page.slug,
    seo: {
      title: page.meta?.title ?? null,
      description: page.meta?.description ?? null,
      image: mediaSummary(page.meta?.image),
    },
    content: await blocksToChat(ctx.payload, page.content as never),
    links: {
      site: status !== 'draft' ? `${ctx.origin}${path}` : null,
      preview: previewUrl(ctx, path),
      admin: adminUrl(ctx, 'pages', page.id),
    },
  }
}

async function loadIssue(ctx: ToolContext, id: number) {
  const latest = await ctx.payload.findByID({
    collection: 'issues',
    id,
    draft: true,
    trash: true,
    depth: 1,
    user: ctx.user,
    overrideAccess: false,
  })
  return issueForChat(ctx, latest, (await publishedIds(ctx, 'issues', [id], true)).has(id))
}

async function loadPage(ctx: ToolContext, id: number) {
  const latest = await ctx.payload.findByID({
    collection: 'pages',
    id,
    draft: true,
    trash: true,
    depth: 1,
    user: ctx.user,
    overrideAccess: false,
  })
  return pageForChat(ctx, latest, (await publishedIds(ctx, 'pages', [id], true)).has(id))
}

const DRAFT_NOTE = 'Сохраняется черновиком; на сайте появится после publish.'

export function registerIssueAndPageTools(server: McpServer, ctx: ToolContext) {
  server.registerTool(
    'get_issue',
    {
      title: 'Открыть номер',
      description:
        'Номер журнала: обложка, выносы, дата выхода и список материалов номера по порядку.',
      inputSchema: { id: ref.describe('id или адрес номера') },
      annotations: { readOnlyHint: true },
    },
    ({ id }) =>
      run(async () => loadIssue(ctx, await resolveId(ctx, 'issues', id, { trash: true }))),
  )

  server.registerTool(
    'save_issue',
    {
      title: 'Создать или изменить номер',
      description:
        'Без id - создать номер, с id - изменить (передавайте только то, что меняется). ' +
        `${DRAFT_NOTE} Материалы добавляются в номер через update_article (поля issue и issue_order).`,
      inputSchema: {
        id: ref.optional().describe('id или адрес номера; не указывать - создать новый'),
        title: z
          .string()
          .min(1)
          .optional()
          .describe('Например «Декабрь 2026»; обязательно при создании'),
        number: z
          .number()
          .int()
          .min(1)
          .optional()
          .describe('Номер по порядку, уникальный; обязательно при создании'),
        slug: z.string().optional(),
        release_date: z
          .string()
          .optional()
          .describe('Дата выхода ГГГГ-ММ-ДД; нужна для публикации'),
        cover_image: mediaRef
          .nullable()
          .optional()
          .describe('Фото обложки (вертикальное 4:5): id из медиатеки'),
        cover_person: ref.nullable().optional().describe('Героиня обложки: id или адрес персоны'),
        cover_lines: z
          .array(z.string().min(1))
          .optional()
          .describe('Выносы на обложку (заменяет весь список)'),
      },
    },
    ({ id, ...args }) =>
      run(async () => {
        const existing =
          id !== undefined
            ? await ctx.payload.findByID({
                collection: 'issues',
                id: await resolveId(ctx, 'issues', id),
                draft: true,
                depth: 0,
                user: ctx.user,
                overrideAccess: false,
              })
            : undefined
        if (!existing && (!args.title || !args.number))
          throw new Error('Для нового номера нужны title и number.')

        const data: Record<string, unknown> = {}
        if (args.title !== undefined) data.title = args.title
        if (args.number !== undefined) data.number = args.number
        if (args.slug !== undefined) data.slug = args.slug
        if (args.release_date !== undefined) {
          if (Number.isNaN(Date.parse(args.release_date)))
            throw new Error('release_date: нужна дата ГГГГ-ММ-ДД.')
          data.releaseDate = new Date(
            `${args.release_date.slice(0, 10)}T12:00:00.000Z`,
          ).toISOString()
        }
        if (
          args.cover_image !== undefined ||
          args.cover_person !== undefined ||
          args.cover_lines !== undefined
        ) {
          const current = existing?.cover
          data.cover = {
            image:
              args.cover_image !== undefined
                ? args.cover_image
                : (idOf(current?.image as never) ?? null),
            person:
              args.cover_person === undefined
                ? (idOf(current?.person as never) ?? null)
                : args.cover_person === null
                  ? null
                  : await resolveId(ctx, 'people', args.cover_person),
            lines:
              args.cover_lines !== undefined
                ? args.cover_lines.map((text) => ({ text }))
                : (current?.lines ?? []).map(({ id: lineId, text }) => ({ id: lineId, text })),
          }
        }

        const doc = existing
          ? await ctx.payload.update({
              collection: 'issues',
              id: existing.id,
              data: { ...data, _status: 'draft' } as never,
              draft: true,
              user: ctx.user,
              overrideAccess: false,
            })
          : await ctx.payload.create({
              collection: 'issues',
              data: { ...data, _status: 'draft' } as never,
              draft: true,
              user: ctx.user,
              overrideAccess: false,
            })
        return {
          message: existing ? 'Номер сохранён черновиком.' : 'Номер создан черновиком.',
          issue: await loadIssue(ctx, doc.id),
        }
      }),
  )

  server.registerTool(
    'get_page',
    {
      title: 'Открыть страницу',
      description:
        'Статическая страница сайта («О журнале», «Рекламодателям», «Контакты» и т. п.) с содержанием по блокам.',
      inputSchema: { id: ref.describe('id или адрес страницы') },
      annotations: { readOnlyHint: true },
    },
    ({ id }) => run(async () => loadPage(ctx, await resolveId(ctx, 'pages', id, { trash: true }))),
  )

  server.registerTool(
    'save_page',
    {
      title: 'Создать или изменить страницу',
      description:
        `Без id - создать страницу, с id - изменить. ${DRAFT_NOTE} ` +
        'content заменяет весь список блоков; чтобы не трогать блок, передайте { "type": "keep", "id": "<id блока>" }. ' +
        'Блок qa (вопрос-ответ) на страницах не используется.',
      inputSchema: {
        id: ref.optional(),
        title: z.string().min(1).optional().describe('Обязательно при создании'),
        slug: z.string().optional().describe('Адрес: /<slug>'),
        content: z.array(blockInput).optional(),
        seo: z
          .object({
            title: z.string().nullable().optional(),
            description: z.string().nullable().optional(),
            image: mediaRef.nullable().optional(),
          })
          .optional(),
      },
    },
    ({ id, ...args }) =>
      run(async () => {
        const existing =
          id !== undefined
            ? await ctx.payload.findByID({
                collection: 'pages',
                id: await resolveId(ctx, 'pages', id),
                draft: true,
                depth: 0,
                user: ctx.user,
                overrideAccess: false,
              })
            : undefined
        if (!existing && !args.title) throw new Error('Для новой страницы нужен title.')

        const data: Record<string, unknown> = {}
        if (args.title !== undefined) data.title = args.title
        if (args.slug !== undefined) data.slug = args.slug
        if (args.content !== undefined) {
          data.content = await chatToBlocks(
            ctx.payload,
            args.content,
            existing?.content as never,
            PAGE_BLOCKS,
          )
        }
        if (args.seo !== undefined) {
          const current = existing?.meta ?? {}
          data.meta = {
            title: args.seo.title !== undefined ? args.seo.title : (current.title ?? null),
            description:
              args.seo.description !== undefined
                ? args.seo.description
                : (current.description ?? null),
            image:
              args.seo.image !== undefined
                ? args.seo.image
                : (idOf(current.image as never) ?? null),
          }
        }

        const doc = existing
          ? await ctx.payload.update({
              collection: 'pages',
              id: existing.id,
              data: { ...data, _status: 'draft' } as never,
              draft: true,
              user: ctx.user,
              overrideAccess: false,
            })
          : await ctx.payload.create({
              collection: 'pages',
              data: { ...data, _status: 'draft' } as never,
              draft: true,
              user: ctx.user,
              overrideAccess: false,
            })
        return {
          message: existing ? 'Страница сохранена черновиком.' : 'Страница создана черновиком.',
          page: await loadPage(ctx, doc.id),
        }
      }),
  )
}
