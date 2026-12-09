// Инструменты для материалов: список, чтение, создание и правка черновика.
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import type { Where } from 'payload'
import { z } from 'zod'

import { ARTICLE_TYPES } from '@/collections/Articles'
import type { Article, Brand, Issue, Person, Rubric } from '@/payload-types'

import { blockInput, blocksToChat, chatToBlocks, mediaSummary } from '../content'
import { adminUrl, idOf, previewUrl, refOf, resolveId, run, type ToolContext } from '../refs'

export const ARTICLE_BLOCKS = [
  'text',
  'qa',
  'quote',
  'image',
  'gallery',
  'video',
  'divider',
] as const

const ref = z.union([z.number().int().positive(), z.string().min(1)])
const mediaRef = z.number().int().positive()
const typeValues = ARTICLE_TYPES.map((t) => t.value) as [string, ...string[]]

export const publicationStatus = (latest: string | null | undefined, mainPublished: boolean) =>
  latest === 'published'
    ? 'published'
    : mainPublished
      ? 'published_with_unpublished_changes'
      : 'draft'

// Какие из документов сейчас опубликованы на сайте (основная версия).
export async function publishedIds(
  ctx: ToolContext,
  collection: 'articles' | 'issues' | 'pages',
  ids: number[],
  trash = false,
): Promise<Set<number>> {
  if (ids.length === 0) return new Set()
  const { docs } = await ctx.payload.find({
    collection,
    where: { and: [{ id: { in: ids } }, { _status: { equals: 'published' } }] },
    draft: false,
    trash,
    limit: ids.length,
    depth: 0,
    select: { _status: true },
    user: ctx.user,
    overrideAccess: false,
  })
  return new Set(docs.map((doc) => doc.id))
}

export const articlePath = (article: Pick<Article, 'slug' | 'rubric'>) => {
  const rubric = refOf<Rubric>(article.rubric as number | Rubric | null)
  return rubric ? `/${rubric.slug}/${article.slug}` : null
}

export async function articleForChat(ctx: ToolContext, article: Article, mainPublished: boolean) {
  const rubric = refOf<Rubric>(article.rubric as number | Rubric)
  const issue = refOf<Issue>(article.issue as number | Issue | null)
  const path = articlePath(article)
  const status = publicationStatus(article._status, mainPublished)
  return {
    id: article.id,
    status,
    in_trash: Boolean(article.deletedAt),
    title: article.title,
    subtitle: article.subtitle ?? null,
    lead: article.lead ?? null,
    type: article.type,
    slug: article.slug,
    rubric: rubric ? { id: rubric.id, title: rubric.title, slug: rubric.slug } : null,
    issue: issue ? { id: issue.id, title: issue.title, number: issue.number } : null,
    issue_order: article.issueOrder ?? null,
    hero_image: mediaSummary(article.heroImage),
    social_image: mediaSummary(article.socialImage),
    people: (article.people ?? []).map((p) => {
      const person = refOf<Person>(p as number | Person)
      return person ? { id: person.id, name: person.name, slug: person.slug } : { id: p }
    }),
    brands: (article.brands ?? []).map((b) => {
      const brand = refOf<Brand>(b as number | Brand)
      return brand ? { id: brand.id, name: brand.name } : { id: b }
    }),
    credits: (article.credits ?? []).map(({ role, name }) => ({ role, name })),
    advertising: {
      is_ad: Boolean(article.advertising?.isAd),
      advertiser_name: article.advertising?.advertiserName ?? null,
      advertiser_inn: article.advertising?.advertiserInn ?? null,
      erid: article.advertising?.erid ?? null,
    },
    published_at: article.publishedAt ?? null,
    updated_at: article.updatedAt,
    seo: {
      title: article.meta?.title ?? null,
      description: article.meta?.description ?? null,
      image: mediaSummary(article.meta?.image),
    },
    content: await blocksToChat(ctx.payload, article.content as never),
    links: {
      site: status !== 'draft' && path ? `${ctx.origin}${path}` : null,
      preview: path ? previewUrl(ctx, path) : null,
      admin: adminUrl(ctx, 'articles', article.id),
    },
  }
}

// Поля материала, общие для создания и правки.
const articleFields = {
  subtitle: z.string().nullable().optional(),
  lead: z.string().nullable().optional().describe('Лид - короткое вступление'),
  type: z
    .enum(typeValues)
    .optional()
    .describe(ARTICLE_TYPES.map((t) => `${t.value} - ${t.label}`).join('; ')),
  rubric: ref.optional().describe('Рубрика: id или адрес (slug), список - в site_overview'),
  issue: ref.nullable().optional().describe('Номер журнала: id или адрес; null - убрать из номера'),
  issue_order: z.number().int().nullable().optional().describe('Порядок в номере, меньше - выше'),
  hero_image: mediaRef
    .nullable()
    .optional()
    .describe('Главное фото: id из медиатеки (обязательно для публикации)'),
  social_image: mediaRef
    .nullable()
    .optional()
    .describe('Картинка для соцсетей, если отличается от главного фото'),
  people: z
    .array(ref)
    .optional()
    .describe('Героини и герои: id или адреса персон (заменяет весь список)'),
  brands: z
    .array(z.number().int().positive())
    .optional()
    .describe('Бренды: id (заменяет весь список)'),
  credits: z
    .array(z.object({ role: z.string().min(1), name: z.string().min(1) }))
    .optional()
    .describe(
      'Над материалом работали: роль и имя, например «Фото» - «Анна Петрова» (заменяет весь список)',
    ),
  advertising: z
    .object({
      is_ad: z.boolean().optional().describe('Признак «реклама»'),
      advertiser_name: z.string().nullable().optional().describe('Рекламодатель'),
      advertiser_inn: z
        .string()
        .nullable()
        .optional()
        .describe('ИНН рекламодателя: 10 или 12 цифр'),
      erid: z.string().nullable().optional().describe('Токен erid из ОРД'),
    })
    .optional()
    .describe('Маркировка рекламы. Не выдумывать: только данные, которые дала редакция.'),
  slug: z.string().optional().describe('Адрес латиницей; если не задан - из заголовка'),
  published_at: z
    .string()
    .nullable()
    .optional()
    .describe('Дата публикации ISO 8601; если пусто - ставится при публикации'),
  seo: z
    .object({
      title: z.string().nullable().optional(),
      description: z.string().nullable().optional(),
      image: mediaRef.nullable().optional(),
    })
    .optional()
    .describe('SEO: менять только по просьбе'),
}

type ArticleInput = { title?: string; content?: z.infer<typeof blockInput>[] } & {
  [K in keyof typeof articleFields]?: z.infer<(typeof articleFields)[K]>
}

const assign = <T>(target: Record<string, unknown>, key: string, value: T | undefined) => {
  if (value !== undefined) target[key] = value
}

async function articleData(ctx: ToolContext, input: ArticleInput, existing?: Article) {
  const data: Record<string, unknown> = {}
  assign(data, 'title', input.title)
  assign(data, 'subtitle', input.subtitle)
  assign(data, 'lead', input.lead)
  assign(data, 'type', input.type)
  assign(data, 'slug', input.slug)
  assign(data, 'issueOrder', input.issue_order)
  assign(data, 'heroImage', input.hero_image)
  assign(data, 'socialImage', input.social_image)
  assign(data, 'brands', input.brands)
  assign(data, 'credits', input.credits)
  if (input.published_at !== undefined) {
    if (input.published_at && Number.isNaN(Date.parse(input.published_at))) {
      throw new Error('published_at: нужна дата в формате 2026-12-31T10:00:00+03:00.')
    }
    data.publishedAt = input.published_at
  }
  if (input.rubric !== undefined) data.rubric = await resolveId(ctx, 'rubrics', input.rubric)
  if (input.issue !== undefined)
    data.issue = input.issue === null ? null : await resolveId(ctx, 'issues', input.issue)
  if (input.people !== undefined)
    data.people = await Promise.all(input.people.map((p) => resolveId(ctx, 'people', p)))
  if (input.advertising !== undefined) {
    const current = existing?.advertising ?? {}
    const ad = input.advertising
    data.advertising = {
      isAd: ad.is_ad ?? current.isAd ?? false,
      advertiserName:
        ad.advertiser_name !== undefined ? ad.advertiser_name : (current.advertiserName ?? null),
      advertiserInn:
        ad.advertiser_inn !== undefined ? ad.advertiser_inn : (current.advertiserInn ?? null),
      erid: ad.erid !== undefined ? ad.erid : (current.erid ?? null),
    }
  }
  if (input.seo !== undefined) {
    const current = existing?.meta ?? {}
    data.meta = {
      title: input.seo.title !== undefined ? input.seo.title : (current.title ?? null),
      description:
        input.seo.description !== undefined ? input.seo.description : (current.description ?? null),
      image:
        input.seo.image !== undefined ? input.seo.image : (idOf(current.image as never) ?? null),
    }
  }
  if (input.content !== undefined) {
    data.content = await chatToBlocks(
      ctx.payload,
      input.content,
      existing?.content as never,
      ARTICLE_BLOCKS,
    )
  }
  return data
}

const CONTENT_HELP =
  'Содержание - список блоков по порядку. Текст переносите дословно, как дала редакция. ' +
  'Чтобы не трогать существующий блок, передайте { "type": "keep", "id": "<id блока>" }.'

export async function loadArticle(ctx: ToolContext, id: number) {
  const latest = await ctx.payload.findByID({
    collection: 'articles',
    id,
    draft: true,
    trash: true,
    depth: 1,
    user: ctx.user,
    overrideAccess: false,
  })
  const published = await publishedIds(ctx, 'articles', [id], true)
  return { latest, mainPublished: published.has(id) }
}

export function registerArticleTools(server: McpServer, ctx: ToolContext) {
  server.registerTool(
    'list_articles',
    {
      title: 'Список материалов',
      description:
        'Найти материалы: по словам в заголовке, статусу, рубрике, номеру, типу или персоне. Сначала новые по дате правки.',
      inputSchema: {
        query: z.string().optional().describe('Слова из заголовка'),
        status: z.enum(['draft', 'published', 'any']).optional().describe('По умолчанию any'),
        rubric: ref.optional(),
        issue: ref.optional(),
        type: z.enum(typeValues).optional(),
        person: ref.optional(),
        in_trash: z.boolean().optional().describe('true - показать материалы в корзине'),
        limit: z.number().int().min(1).max(50).optional().describe('По умолчанию 20'),
        page: z.number().int().min(1).optional(),
      },
      annotations: { readOnlyHint: true },
    },
    (args) =>
      run(async () => {
        const and: Where[] = []
        if (args.query) and.push({ title: { like: args.query } })
        if (args.rubric !== undefined)
          and.push({ rubric: { equals: await resolveId(ctx, 'rubrics', args.rubric) } })
        if (args.issue !== undefined)
          and.push({ issue: { equals: await resolveId(ctx, 'issues', args.issue) } })
        if (args.type) and.push({ type: { equals: args.type } })
        if (args.person !== undefined)
          and.push({ people: { in: [await resolveId(ctx, 'people', args.person)] } })
        if (args.in_trash) and.push({ deletedAt: { exists: true } })
        if (args.status === 'published') {
          // опубликованные на сайте - по основной версии
          const { docs } = await ctx.payload.find({
            collection: 'articles',
            where: { _status: { equals: 'published' } },
            draft: false,
            trash: Boolean(args.in_trash),
            pagination: false,
            depth: 0,
            select: { _status: true },
            user: ctx.user,
            overrideAccess: false,
          })
          and.push({ id: { in: docs.map((doc) => doc.id) } })
        }
        const result = await ctx.payload.find({
          collection: 'articles',
          where: and.length ? { and } : undefined,
          draft: true,
          trash: Boolean(args.in_trash),
          sort: '-updatedAt',
          limit: args.limit ?? 20,
          page: args.page ?? 1,
          depth: 1,
          select: {
            title: true,
            slug: true,
            type: true,
            rubric: true,
            issue: true,
            publishedAt: true,
            updatedAt: true,
            deletedAt: true,
            _status: true,
          },
          populate: { rubrics: { title: true, slug: true }, issues: { title: true, number: true } },
          user: ctx.user,
          overrideAccess: false,
        })
        const live = await publishedIds(
          ctx,
          'articles',
          result.docs.map((d) => d.id),
          Boolean(args.in_trash),
        )
        let items = result.docs.map((doc) => {
          const rubric = refOf<Rubric>(doc.rubric as number | Rubric)
          const issue = refOf<Issue>(doc.issue as number | Issue | null)
          return {
            id: doc.id,
            title: doc.title,
            status: publicationStatus(doc._status, live.has(doc.id)),
            type: doc.type,
            rubric: rubric?.title ?? null,
            issue: issue ? `№${issue.number} ${issue.title}` : null,
            published_at: doc.publishedAt ?? null,
            updated_at: doc.updatedAt,
            in_trash: Boolean(doc.deletedAt),
          }
        })
        if (args.status === 'draft') items = items.filter((item) => item.status === 'draft')
        return { total: result.totalDocs, page: result.page, pages: result.totalPages, items }
      }),
  )

  server.registerTool(
    'get_article',
    {
      title: 'Открыть материал',
      description:
        'Материал целиком: поля, связи, маркировка рекламы и содержание по блокам (текст в Markdown). ' +
        'Показывает последнюю версию, включая неопубликованные правки.',
      inputSchema: { id: ref.describe('id или адрес (slug) материала') },
      annotations: { readOnlyHint: true },
    },
    ({ id }) =>
      run(async () => {
        const { latest, mainPublished } = await loadArticle(
          ctx,
          await resolveId(ctx, 'articles', id, { trash: true }),
        )
        return articleForChat(ctx, latest, mainPublished)
      }),
  )

  server.registerTool(
    'create_article',
    {
      title: 'Создать материал',
      description:
        'Создать материал. Всегда сохраняется черновиком - на сайте не появится, пока его не опубликуют (publish). ' +
        'Для публикации понадобятся рубрика и главное фото. ' +
        CONTENT_HELP,
      inputSchema: {
        title: z.string().min(1).max(300).describe('Заголовок'),
        ...articleFields,
        content: z.array(blockInput).optional().describe('Блоки содержания по порядку'),
      },
    },
    (args) =>
      run(async () => {
        const data = await articleData(ctx, args as ArticleInput)
        const doc = await ctx.payload.create({
          collection: 'articles',
          data: { ...data, _status: 'draft' } as never,
          draft: true,
          user: ctx.user,
          overrideAccess: false,
        })
        const { latest } = await loadArticle(ctx, doc.id)
        return { message: 'Черновик создан.', article: await articleForChat(ctx, latest, false) }
      }),
  )

  server.registerTool(
    'update_article',
    {
      title: 'Изменить материал',
      description:
        'Изменить поля материала. Передавайте только то, что меняется. Правки сохраняются черновиком: ' +
        'если материал уже на сайте, там остаётся прежняя версия, пока правки не опубликуют (publish). ' +
        'content заменяет весь список блоков. ' +
        CONTENT_HELP,
      inputSchema: {
        id: ref.describe('id или адрес материала'),
        title: z.string().min(1).max(300).optional(),
        ...articleFields,
        content: z.array(blockInput).optional(),
      },
      annotations: { idempotentHint: true },
    },
    ({ id, ...args }) =>
      run(async () => {
        const articleId = await resolveId(ctx, 'articles', id)
        const existing = await ctx.payload.findByID({
          collection: 'articles',
          id: articleId,
          draft: true,
          depth: 0,
          user: ctx.user,
          overrideAccess: false,
        })
        const data = await articleData(ctx, args as ArticleInput, existing)
        if (Object.keys(data).length === 0)
          throw new Error('Нечего менять: не передано ни одного поля.')
        await ctx.payload.update({
          collection: 'articles',
          id: articleId,
          data: { ...data, _status: 'draft' } as never,
          draft: true,
          user: ctx.user,
          overrideAccess: false,
        })
        const { latest, mainPublished } = await loadArticle(ctx, articleId)
        return {
          message: mainPublished
            ? 'Правки сохранены черновиком. На сайте пока прежняя версия - чтобы показать правки, опубликуйте (publish).'
            : 'Черновик сохранён.',
          article: await articleForChat(ctx, latest, mainPublished),
        }
      }),
  )
}
