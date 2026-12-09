// Общие помощники инструментов: ссылки на сайт, поиск по id или адресу,
// понятные сообщения об ошибках.
import { APIError, type CollectionSlug, type Payload, ValidationError } from 'payload'

import type { ConnectorUser } from './oauth'

export type ToolContext = { payload: Payload; user: ConnectorUser; origin: string }

// Коллекции, с которыми работает коннектор. Пользователи и настройки
// сайта сюда не входят - по решению владельца.
export const CONTENT_COLLECTIONS = [
  'articles',
  'issues',
  'pages',
  'rubrics',
  'people',
  'brands',
] as const
export type ContentCollection = (typeof CONTENT_COLLECTIONS)[number]
export const DRAFT_COLLECTIONS = ['articles', 'issues', 'pages'] as const
export type DraftCollection = (typeof DRAFT_COLLECTIONS)[number]

export const COLLECTION_LABELS: Record<ContentCollection | 'media', string> = {
  articles: 'материал',
  issues: 'номер',
  pages: 'страница',
  rubrics: 'рубрика',
  people: 'персона',
  brands: 'бренд',
  media: 'фото',
}

const SLUGGED = new Set<string>(['articles', 'issues', 'pages', 'rubrics', 'people'])

// id числом, числом в строке или адрес (slug) - вернуть id.
export async function resolveId(
  ctx: ToolContext,
  collection: CollectionSlug,
  value: number | string,
  options: { trash?: boolean } = {},
): Promise<number> {
  if (typeof value === 'number') return value
  const trimmed = value.trim()
  if (/^\d+$/.test(trimmed)) return Number(trimmed)
  if (!SLUGGED.has(collection)) {
    throw new Error(
      `Укажите числовой id (${COLLECTION_LABELS[collection as ContentCollection] ?? collection}).`,
    )
  }
  const { docs } = await ctx.payload.find({
    collection,
    where: { slug: { equals: trimmed } },
    limit: 1,
    depth: 0,
    draft: true,
    trash: options.trash,
    user: ctx.user,
    overrideAccess: false,
    select: {},
  })
  const doc = docs[0]
  if (!doc)
    throw new Error(
      `Не найдено: ${COLLECTION_LABELS[collection as ContentCollection] ?? collection} «${trimmed}».`,
    )
  return doc.id as number
}

export const adminUrl = (ctx: ToolContext, collection: string, id: number) =>
  `${ctx.origin}/admin/collections/${collection}/${id}`

export const previewUrl = (ctx: ToolContext, path: string) =>
  `${ctx.origin}/preview?path=${encodeURIComponent(path)}`

// Названия полей для чата (как в инструментах), а не внутренние имена.
const FIELD_NAMES: Record<string, string> = {
  heroImage: 'hero_image',
  socialImage: 'social_image',
  issueOrder: 'issue_order',
  publishedAt: 'published_at',
  releaseDate: 'release_date',
  'cover.image': 'cover_image',
  'cover.person': 'cover_person',
  'advertising.isAd': 'advertising.is_ad',
  'advertising.advertiserName': 'advertising.advertiser_name',
  'advertising.advertiserInn': 'advertising.advertiser_inn',
  'advertising.erid': 'advertising.erid',
}

export function describeError(error: unknown): string {
  if (error instanceof ValidationError) {
    const lines = error.data.errors.map((e) => {
      const field = FIELD_NAMES[e.path] ?? e.path
      return `- ${e.message}${field ? ` (поле: ${field})` : ''}`
    })
    return `Не сохранено:\n${lines.join('\n')}`
  }
  if (error instanceof APIError) {
    if (error.status === 403) return 'Нет прав на это действие.'
    if (error.status === 404) return 'Не найдено. Проверьте id (возможно, документ в корзине).'
    return error.message
  }
  if (error instanceof Error) return error.message
  return 'Неизвестная ошибка.'
}

export const asText = (data: unknown) => ({
  content: [
    {
      type: 'text' as const,
      text: typeof data === 'string' ? data : JSON.stringify(data, null, 2),
    },
  ],
})

export async function run(handler: () => Promise<unknown>) {
  try {
    return asText(await handler())
  } catch (error) {
    return { isError: true, ...asText(describeError(error)) }
  }
}

// Ссылка на документ: id или краткие данные.
export const refOf = <T extends { id: number }>(value: number | T | null | undefined): T | null =>
  value && typeof value === 'object' ? value : null

export const idOf = (value: number | { id: number } | null | undefined): number | null =>
  value && typeof value === 'object' ? value.id : (value ?? null)
