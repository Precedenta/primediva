// Публикация, снятие с публикации, корзина и предпросмотр.
// Удаления навсегда через чат нет: только в корзину, откуда документ
// возвращается в админке или инструментом restore_from_trash.
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import { z } from 'zod'

import { formatDateTime } from '@/lib/format'
import type { Article, Issue, Page } from '@/payload-types'

import { existingMedia } from './layout'
import { checkArticle, checkIssue, checkPage, type CheckReport } from '../check'
import {
  COLLECTION_LABELS,
  CONTENT_COLLECTIONS,
  DRAFT_COLLECTIONS,
  type DraftCollection,
  previewUrl,
  resolveId,
  run,
  type ToolContext,
} from '../refs'
import { createShareToken, shareUrl } from '../share'
import { articlePath } from './articles'

const ref = z.union([z.number().int().positive(), z.string().min(1)])

// Адрес документа на сайте (у материала без рубрики адреса нет).
export function pathOf(collection: DraftCollection, doc: Article | Issue | Page): string | null {
  if (collection === 'articles') return articlePath(doc as Article)
  if (collection === 'issues') return `/issues/${doc.slug}`
  return `/${doc.slug}`
}

const titleOf = (doc: { title?: string | null; name?: string | null; id: number }) =>
  doc.title ?? doc.name ?? `#${doc.id}`

export function registerLifecycleTools(server: McpServer, ctx: ToolContext) {
  server.registerTool(
    'publish',
    {
      title: 'Опубликовать',
      description:
        'Опубликовать последнюю версию материала, номера или страницы на сайте. Вызывать только по прямой просьбе ' +
        'редакции, после того как она посмотрела предпросмотр. Рекламный материал (тип partner или признак «реклама») ' +
        'не опубликуется без рекламодателя, ИНН и erid - это правило сайта, его нельзя обойти.',
      inputSchema: {
        collection: z.enum(DRAFT_COLLECTIONS),
        id: ref.describe('id или адрес'),
      },
      annotations: { destructiveHint: false, idempotentHint: true, openWorldHint: true },
    },
    ({ collection, id }) =>
      run(async () => {
        const docId = await resolveId(ctx, collection, id)
        const doc = (await ctx.payload.update({
          collection,
          id: docId,
          data: { _status: 'published' },
          draft: false,
          depth: 1,
          user: ctx.user,
          overrideAccess: false,
        })) as Article | Issue | Page
        const path = pathOf(collection, doc)
        return {
          message: `Опубликовано: ${COLLECTION_LABELS[collection]} «${titleOf(doc)}».`,
          url: path ? `${ctx.origin}${path}` : null,
        }
      }),
  )

  server.registerTool(
    'unpublish',
    {
      title: 'Снять с публикации',
      description:
        'Убрать материал, номер или страницу с сайта: документ станет черновиком, ничего не удаляется. Только по прямой просьбе.',
      inputSchema: { collection: z.enum(DRAFT_COLLECTIONS), id: ref },
      annotations: { destructiveHint: true, idempotentHint: true, openWorldHint: true },
    },
    ({ collection, id }) =>
      run(async () => {
        const docId = await resolveId(ctx, collection, id)
        const doc = (await ctx.payload.update({
          collection,
          id: docId,
          data: { _status: 'draft' },
          draft: false,
          // как кнопка «Снять с публикации» в админке: проверяется только статус
          unpublishAllLocales: true,
          depth: 0,
          user: ctx.user,
          overrideAccess: false,
        })) as Article | Issue | Page
        return {
          message: `Снято с публикации: ${COLLECTION_LABELS[collection]} «${titleOf(doc)}». Теперь это черновик.`,
        }
      }),
  )

  server.registerTool(
    'move_to_trash',
    {
      title: 'Убрать в корзину',
      description:
        'Переместить документ в корзину: он пропадёт с сайта, но его можно вернуть (restore_from_trash или в админке). ' +
        'Удалить навсегда через чат нельзя. Только по прямой просьбе, переспросив название.',
      inputSchema: { collection: z.enum(CONTENT_COLLECTIONS), id: ref },
      annotations: { destructiveHint: true, idempotentHint: true, openWorldHint: true },
    },
    ({ collection, id }) =>
      run(async () => {
        const docId = await resolveId(ctx, collection, id)
        const doc = await ctx.payload.update({
          collection,
          id: docId,
          data: { deletedAt: new Date().toISOString() },
          depth: 0,
          user: ctx.user,
          overrideAccess: false,
        })
        return {
          message: `В корзине: ${COLLECTION_LABELS[collection]} «${titleOf(doc as never)}». Вернуть можно инструментом restore_from_trash или в админке.`,
        }
      }),
  )

  server.registerTool(
    'restore_from_trash',
    {
      title: 'Вернуть из корзины',
      description:
        'Вернуть документ из корзины. Материалы, номера и страницы возвращаются черновиком.',
      inputSchema: { collection: z.enum(CONTENT_COLLECTIONS), id: ref },
      annotations: { idempotentHint: true },
    },
    ({ collection, id }) =>
      run(async () => {
        const docId = await resolveId(ctx, collection, id, { trash: true })
        const hasDrafts = (DRAFT_COLLECTIONS as readonly string[]).includes(collection)
        const { docs, errors } = await ctx.payload.update({
          collection,
          where: { and: [{ id: { equals: docId } }, { deletedAt: { exists: true } }] },
          data: { deletedAt: null, ...(hasDrafts ? { _status: 'draft' } : {}) } as never,
          trash: true,
          depth: 0,
          user: ctx.user,
          overrideAccess: false,
        })
        if (errors.length > 0) throw new Error(errors.map((e) => e.message).join('; '))
        if (docs.length === 0) throw new Error('В корзине такого документа нет.')
        return {
          message: `Возвращено из корзины: ${COLLECTION_LABELS[collection]} «${titleOf(docs[0] as never)}»${hasDrafts ? ' (черновиком)' : ''}.`,
        }
      }),
  )

  server.registerTool(
    'get_preview_link',
    {
      title: 'Ссылка на предпросмотр',
      description:
        'Две ссылки на черновик - таким, каким он будет на сайте. preview открывается у сотрудника, вошедшего в ' +
        'админку. share_link открывается без входа, с телефона, 24 часа, и показывает только этот черновик: ' +
        'её можно переслать редакции. Кто получит share_link, увидит черновик - не публикуй её и не отправляй ' +
        'посторонним. Посетителям сайта черновик не виден.',
      inputSchema: { collection: z.enum(DRAFT_COLLECTIONS), id: ref },
      annotations: { readOnlyHint: true },
    },
    ({ collection, id }) => run(async () => previewLinks(ctx, collection, id)),
  )

  server.registerTool(
    'check_draft',
    {
      title: 'Проверить черновик',
      description:
        'Проверить материал, номер или страницу перед публикацией: маркировка рекламы, рубрика, фото (alt, файл ' +
        'на сервере, размер главного фото), пустые блоки, ссылки на видео, внешние ссылки (открываются ли). ' +
        'errors - что помешает публикации или сломает страницу, warnings - замечания на усмотрение редакции. ' +
        'Ничего не меняет. Тексты не оценивает - опечатки и факты проверяй сам и сообщай редакции.',
      inputSchema: { collection: z.enum(DRAFT_COLLECTIONS), id: ref },
      annotations: { readOnlyHint: true, openWorldHint: true },
    },
    ({ collection, id }) =>
      run(async () => {
        const docId = await resolveId(ctx, collection, id)
        const asUser = { user: ctx.user, overrideAccess: false } as const
        const doc = (await ctx.payload.findByID({
          collection,
          id: docId,
          draft: true,
          depth: 1,
          ...asUser,
        })) as Article | Issue | Page
        let report: CheckReport
        if (collection === 'articles')
          report = await checkArticle(doc as Article, (html) => existingMedia(ctx, html))
        else if (collection === 'pages') report = await checkPage(doc as Page)
        else {
          const inIssue = { issue: { equals: docId } }
          const [total, published] = await Promise.all([
            ctx.payload.count({ collection: 'articles', where: inIssue, ...asUser }),
            ctx.payload.count({
              collection: 'articles',
              where: { and: [inIssue, { _status: { equals: 'published' } }] },
              ...asUser,
            }),
          ])
          report = await checkIssue(doc as Issue, {
            total: total.totalDocs,
            published: published.totalDocs,
          })
        }
        const links = pathOf(collection, doc) ? await previewLinks(ctx, collection, docId) : null
        return {
          title: titleOf(doc),
          ready_to_publish: report.errors.length === 0,
          summary:
            report.errors.length === 0 && report.warnings.length === 0
              ? 'Замечаний нет.'
              : `Ошибок: ${report.errors.length}, замечаний: ${report.warnings.length}.`,
          ...report,
          ...links,
        }
      }),
  )
}

// Ссылки на предпросмотр: для вошедших сотрудников и на 24 часа без входа.
export async function previewLinks(
  ctx: ToolContext,
  collection: DraftCollection,
  id: number | string,
) {
  const docId = await resolveId(ctx, collection, id)
  const doc = (await ctx.payload.findByID({
    collection,
    id: docId,
    draft: true,
    depth: 1,
    user: ctx.user,
    overrideAccess: false,
  })) as Article | Issue | Page
  const path = pathOf(collection, doc)
  if (!path)
    throw new Error('У материала нет рубрики - сначала укажите её (update_article, поле rubric).')
  const { token, expiresAt } = createShareToken({ collection, id: docId, user: ctx.user.id })
  return {
    preview: previewUrl(ctx, path),
    share_link: shareUrl(ctx.origin, token),
    share_link_expires: `${formatDateTime(expiresAt)} (МСК)`,
  }
}
