// Публикация, снятие с публикации, корзина и предпросмотр.
// Удаления навсегда через чат нет: только в корзину, откуда документ
// возвращается в админке или инструментом restore_from_trash.
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import { z } from 'zod'

import type { Article, Issue, Page } from '@/payload-types'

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
import { articlePath } from './articles'

const ref = z.union([z.number().int().positive(), z.string().min(1)])

function pathOf(collection: DraftCollection, doc: Article | Issue | Page): string | null {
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
        'Ссылка, по которой сотрудник увидит черновик таким, каким он будет на сайте. Открывается в браузере, ' +
        'где выполнен вход в админку сайта; посетителям черновик не виден.',
      inputSchema: { collection: z.enum(DRAFT_COLLECTIONS), id: ref },
      annotations: { readOnlyHint: true },
    },
    ({ collection, id }) =>
      run(async () => {
        const doc = (await ctx.payload.findByID({
          collection,
          id: await resolveId(ctx, collection, id),
          draft: true,
          depth: 1,
          user: ctx.user,
          overrideAccess: false,
        })) as Article | Issue | Page
        const path = pathOf(collection, doc)
        if (!path)
          throw new Error(
            'У материала нет рубрики - сначала укажите её (update_article, поле rubric).',
          )
        return { preview: previewUrl(ctx, path) }
      }),
  )
}
