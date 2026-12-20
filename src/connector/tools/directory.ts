// Справочники: рубрики, персоны, бренды, медиатека; общий список с поиском.
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import type { Where } from 'payload'
import { z } from 'zod'

import type { Brand, Issue, Media, Page, Person, Rubric } from '@/payload-types'

import { mediaSummary } from '../content'
import { adminUrl, resolveId, run, type ToolContext } from '../refs'
import { publicationStatus, publishedIds } from './articles'

const ref = z.union([z.number().int().positive(), z.string().min(1)])
const mediaRef = z.number().int().positive()

const LISTABLE = ['issues', 'pages', 'rubrics', 'people', 'brands', 'media'] as const
type Listable = (typeof LISTABLE)[number]

const SEARCH_FIELDS: Record<Listable, string[]> = {
  issues: ['title'],
  pages: ['title'],
  rubrics: ['title'],
  people: ['name'],
  brands: ['name'],
  media: ['alt', 'caption', 'filename', 'photographer', 'source'],
}

const SORT: Record<Listable, string> = {
  issues: '-number',
  pages: 'title',
  rubrics: 'order',
  people: 'name',
  brands: 'name',
  media: '-createdAt',
}

function itemForChat(collection: Listable, doc: Record<string, unknown>) {
  switch (collection) {
    case 'issues': {
      const issue = doc as unknown as Issue
      return {
        id: issue.id,
        title: issue.title,
        number: issue.number,
        slug: issue.slug,
        release_date: issue.releaseDate,
      }
    }
    case 'pages': {
      const page = doc as unknown as Page
      return { id: page.id, title: page.title, slug: page.slug }
    }
    case 'rubrics': {
      const rubric = doc as unknown as Rubric
      return {
        id: rubric.id,
        title: rubric.title,
        slug: rubric.slug,
        description: rubric.description ?? null,
        order: rubric.order,
      }
    }
    case 'people': {
      const person = doc as unknown as Person
      return {
        id: person.id,
        name: person.name,
        slug: person.slug,
        description: person.description ?? null,
        photo: mediaSummary(person.photo),
        socials: (person.socials ?? []).map(({ label, url }) => ({ label, url })),
      }
    }
    case 'brands': {
      const brand = doc as unknown as Brand
      return {
        id: brand.id,
        name: brand.name,
        website: brand.website ?? null,
        description: brand.description ?? null,
        logo: mediaSummary(brand.logo),
      }
    }
    case 'media': {
      const media = doc as unknown as Media
      return {
        id: media.id,
        alt: media.alt,
        caption: media.caption ?? null,
        photographer: media.photographer ?? null,
        source: media.source ?? null,
        filename: media.filename,
        width: media.width,
        height: media.height,
        url: media.url,
      }
    }
  }
}

export function registerDirectoryTools(server: McpServer, ctx: ToolContext) {
  server.registerTool(
    'list_items',
    {
      title: 'Список: номера, страницы, рубрики, персоны, бренды, фото',
      description:
        'Найти документы в разделе сайта. media - медиатека: здесь берите id фото для материалов. ' +
        'Фото загружаются только в админке (раздел «Медиатека»).',
      inputSchema: {
        collection: z.enum(LISTABLE),
        query: z.string().optional().describe('Слова для поиска (название, имя, описание фото)'),
        in_trash: z.boolean().optional().describe('true - показать то, что в корзине'),
        limit: z.number().int().min(1).max(100).optional().describe('По умолчанию 30'),
        page: z.number().int().min(1).optional(),
      },
      annotations: { readOnlyHint: true },
    },
    ({ collection, query, in_trash, limit, page }) =>
      run(async () => {
        const and: Where[] = []
        if (query)
          and.push({ or: SEARCH_FIELDS[collection].map((field) => ({ [field]: { like: query } })) })
        if (in_trash) and.push({ deletedAt: { exists: true } })
        const withDrafts = collection === 'issues' || collection === 'pages'
        const result = await ctx.payload.find({
          collection,
          where: and.length ? { and } : undefined,
          draft: withDrafts ? true : undefined,
          trash: collection === 'media' ? undefined : Boolean(in_trash),
          sort: SORT[collection],
          limit: limit ?? 30,
          page: page ?? 1,
          depth: 1,
          user: ctx.user,
          overrideAccess: false,
        })
        const docs = result.docs as unknown as Record<string, unknown>[]
        const live = withDrafts
          ? await publishedIds(
              ctx,
              collection,
              docs.map((d) => d.id as number),
              Boolean(in_trash),
            )
          : null
        const items = docs.map((doc) => ({
          ...itemForChat(collection, doc),
          ...(live
            ? { status: publicationStatus(doc._status as string, live.has(doc.id as number)) }
            : {}),
          ...(doc.deletedAt ? { in_trash: true } : {}),
        }))
        return { total: result.totalDocs, page: result.page, pages: result.totalPages, items }
      }),
  )

  server.registerTool(
    'save_rubric',
    {
      title: 'Создать или изменить рубрику',
      description:
        'Без id - создать рубрику, с id - изменить. Рубрики не имеют черновиков: изменения сразу видны на сайте. ' +
        'Новые рубрики создавайте только по прямой просьбе редакции.',
      inputSchema: {
        id: ref.optional(),
        title: z.string().min(1).optional().describe('Обязательно при создании'),
        slug: z.string().optional().describe('Адрес рубрики: /<slug>'),
        description: z.string().nullable().optional(),
        order: z.number().int().optional().describe('Порядок в меню: меньше - выше'),
      },
    },
    ({ id, title, slug, description, order }) =>
      run(async () => {
        const data: Record<string, unknown> = {}
        if (title !== undefined) data.title = title
        if (slug !== undefined) data.slug = slug
        if (description !== undefined) data.description = description
        if (order !== undefined) data.order = order
        if (id === undefined && !title) throw new Error('Для новой рубрики нужен title.')
        const doc =
          id === undefined
            ? await ctx.payload.create({
                collection: 'rubrics',
                data: data as never,
                user: ctx.user,
                overrideAccess: false,
              })
            : await ctx.payload.update({
                collection: 'rubrics',
                id: await resolveId(ctx, 'rubrics', id),
                data,
                user: ctx.user,
                overrideAccess: false,
              })
        return {
          message: id === undefined ? 'Рубрика создана.' : 'Рубрика сохранена.',
          rubric: itemForChat('rubrics', doc as never),
        }
      }),
  )

  server.registerTool(
    'save_person',
    {
      title: 'Создать или изменить персону',
      description: 'Героини, герои, авторы. Без id - создать, с id - изменить. Сохраняется сразу.',
      inputSchema: {
        id: ref.optional(),
        name: z.string().min(1).optional().describe('Имя; обязательно при создании'),
        slug: z.string().optional(),
        description: z.string().nullable().optional().describe('Коротко о человеке'),
        photo: mediaRef.nullable().optional().describe('id фото из медиатеки'),
        socials: z
          .array(z.object({ label: z.string().min(1), url: z.string().url() }))
          .optional()
          .describe('Соцсети (заменяет весь список)'),
      },
    },
    ({ id, ...args }) =>
      run(async () => {
        const data: Record<string, unknown> = {}
        for (const key of ['name', 'slug', 'description', 'photo', 'socials'] as const) {
          if (args[key] !== undefined) data[key] = args[key]
        }
        if (id === undefined && !args.name) throw new Error('Для новой персоны нужно имя (name).')
        const doc =
          id === undefined
            ? await ctx.payload.create({
                collection: 'people',
                data: data as never,
                user: ctx.user,
                overrideAccess: false,
              })
            : await ctx.payload.update({
                collection: 'people',
                id: await resolveId(ctx, 'people', id),
                data,
                depth: 1,
                user: ctx.user,
                overrideAccess: false,
              })
        return {
          message: id === undefined ? 'Персона создана.' : 'Персона сохранена.',
          person: itemForChat('people', doc as never),
        }
      }),
  )

  server.registerTool(
    'save_brand',
    {
      title: 'Создать или изменить бренд',
      description: 'Без id - создать бренд, с id - изменить. Сохраняется сразу.',
      inputSchema: {
        id: z.number().int().positive().optional(),
        name: z.string().min(1).optional().describe('Обязательно при создании'),
        website: z.string().nullable().optional(),
        description: z.string().nullable().optional(),
        logo: mediaRef.nullable().optional().describe('id логотипа из медиатеки'),
      },
    },
    ({ id, ...args }) =>
      run(async () => {
        const data: Record<string, unknown> = {}
        for (const key of ['name', 'website', 'description', 'logo'] as const) {
          if (args[key] !== undefined) data[key] = args[key]
        }
        if (id === undefined && !args.name)
          throw new Error('Для нового бренда нужно название (name).')
        const doc =
          id === undefined
            ? await ctx.payload.create({
                collection: 'brands',
                data: data as never,
                user: ctx.user,
                overrideAccess: false,
              })
            : await ctx.payload.update({
                collection: 'brands',
                id,
                data,
                depth: 1,
                user: ctx.user,
                overrideAccess: false,
              })
        return {
          message: id === undefined ? 'Бренд создан.' : 'Бренд сохранён.',
          brand: itemForChat('brands', doc as never),
        }
      }),
  )

  server.registerTool(
    'update_media_info',
    {
      title: 'Описание фото',
      description:
        'Изменить описание фото в медиатеке: alt (что на фото, для незрячих), подпись, автор съёмки, источник. ' +
        'Сам файл не меняется. Менять только по просьбе редакции.',
      inputSchema: {
        id: z.number().int().positive(),
        alt: z.string().min(1).optional(),
        caption: z.string().nullable().optional(),
        photographer: z.string().nullable().optional(),
        source: z.string().nullable().optional(),
      },
      annotations: { idempotentHint: true },
    },
    ({ id, alt, caption, photographer, source }) =>
      run(async () => {
        const data: Record<string, unknown> = {}
        if (alt !== undefined) data.alt = alt
        if (caption !== undefined) data.caption = caption
        if (photographer !== undefined) data.photographer = photographer
        if (source !== undefined) data.source = source
        if (Object.keys(data).length === 0) throw new Error('Нечего менять.')
        const doc = await ctx.payload.update({
          collection: 'media',
          id,
          data,
          user: ctx.user,
          overrideAccess: false,
        })
        return {
          message: 'Описание фото сохранено.',
          media: { ...itemForChat('media', doc as never), admin: adminUrl(ctx, 'media', doc.id) },
        }
      }),
  )
}
