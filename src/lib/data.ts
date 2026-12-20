// Данные для страниц сайта. Посетителям - только опубликованное.
// Черновики видны лишь в режиме предпросмотра (/preview, /preview/share).
import configPromise from '@payload-config'
import { cookies, draftMode, headers } from 'next/headers'
import { getPayload, type Where } from 'payload'
import { cache } from 'react'

import {
  readShareToken,
  SHARE_COOKIE,
  type ShareCollection,
  type ShareGrant,
} from '@/connector/share'
import type { Article, Issue, Media, Page, Person, Rubric } from '@/payload-types'

export const getPayloadClient = () => getPayload({ config: configPromise })

const published: Where = { _status: { equals: 'published' } }
const and = (...conditions: Where[]): Where => ({ and: conditions })

// Кто смотрит черновики (режим черновиков Next.js включён подписанной
// кукой): сотрудник, вошедший в админку, - любые; гость со ссылкой на
// 24 часа (src/connector/share.ts) - только тот документ, на который она
// выдана. Остальным - только опубликованное.
export type PreviewState = { staff: boolean; share: ShareGrant | null }

export const getPreviewState = cache(async (): Promise<PreviewState> => {
  if (!(await draftMode()).isEnabled) return { staff: false, share: null }
  const payload = await getPayloadClient()
  const { user } = await payload.auth({ headers: await headers() })
  if (user) return { staff: true, share: null }
  const share = readShareToken((await cookies()).get(SHARE_COOKIE)?.value)
  if (!share) return { staff: false, share: null }
  // сотрудника, выдавшего ссылку, удалили - ссылка больше не действует
  const issuer = await payload.findByID({
    collection: 'users',
    id: share.user,
    depth: 0,
    disableErrors: true,
  })
  return { staff: false, share: issuer ? share : null }
})

export const isPreview = cache(async (): Promise<boolean> => {
  const { staff, share } = await getPreviewState()
  return staff || Boolean(share)
})

// Один документ по адресу. Сотруднику в предпросмотре - последняя версия,
// включая черновик; гостю со ссылкой - черновик только «своего» документа.
async function findBySlug(collection: ShareCollection, slug: string, depth: number) {
  const payload = await getPayloadClient()
  const { staff, share } = await getPreviewState()
  const where: Where = { slug: { equals: slug } }
  if (share?.collection === collection) {
    const { docs } = await payload.find({
      collection,
      where: and(where, { id: { equals: share.id } }),
      draft: true,
      limit: 1,
      depth,
    })
    if (docs[0]) return docs[0]
  }
  const { docs } = await payload.find({
    collection,
    where: staff ? where : and(published, where),
    draft: staff,
    limit: 1,
    depth,
  })
  return docs[0] ?? null
}

export const getSiteChrome = cache(async () => {
  const payload = await getPayloadClient()
  const [settings, navigation, footer, rubrics] = await Promise.all([
    payload.findGlobal({ slug: 'site-settings', depth: 0 }),
    payload.findGlobal({ slug: 'navigation', depth: 1 }),
    payload.findGlobal({ slug: 'footer', depth: 1 }),
    getRubrics(),
  ])
  return { settings, navigation, footer, rubrics }
})

export const getRubrics = cache(async (): Promise<Rubric[]> => {
  const payload = await getPayloadClient()
  const { docs } = await payload.find({
    collection: 'rubrics',
    sort: 'order',
    limit: 100,
    depth: 0,
  })
  return docs
})

export const getRubricBySlug = cache(async (slug: string): Promise<Rubric | null> => {
  const payload = await getPayloadClient()
  const { docs } = await payload.find({
    collection: 'rubrics',
    where: { slug: { equals: slug } },
    limit: 1,
    depth: 0,
  })
  return docs[0] ?? null
})

export async function getIssues({
  limit = 24,
  excludeId,
}: { limit?: number; excludeId?: number } = {}) {
  const payload = await getPayloadClient()
  const where = excludeId ? and(published, { id: { not_equals: excludeId } }) : published
  const { docs } = await payload.find({
    collection: 'issues',
    where,
    sort: '-releaseDate',
    limit,
    depth: 1,
    draft: false,
  })
  return docs as Issue[]
}

export async function getCurrentIssue(): Promise<Issue | null> {
  const [issue] = await getIssues({ limit: 1 })
  return issue ?? null
}

export const getIssueBySlug = cache(async (slug: string): Promise<Issue | null> => {
  return (await findBySlug('issues', slug, 1)) as Issue | null
})

export async function getArticles({
  where,
  limit = 12,
  sort = '-publishedAt',
}: {
  where?: Where
  limit?: number
  sort?: string
} = {}): Promise<Article[]> {
  const payload = await getPayloadClient()
  const { docs } = await payload.find({
    collection: 'articles',
    where: where ? and(published, where) : published,
    sort,
    limit,
    depth: 1,
    draft: false,
  })
  return docs
}

export const getArticleBySlug = cache(async (slug: string): Promise<Article | null> => {
  return (await findBySlug('articles', slug, 2)) as Article | null
})

export const getPageBySlug = cache(async (slug: string): Promise<Page | null> => {
  return (await findBySlug('pages', slug, 1)) as Page | null
})

// Фото из медиатеки по списку id (для своей вёрстки материала).
export async function getMediaByIds(ids: number[]): Promise<Map<number, Media>> {
  const unique = [...new Set(ids)].slice(0, 200)
  if (!unique.length) return new Map()
  const payload = await getPayloadClient()
  const { docs } = await payload.find({
    collection: 'media',
    where: { id: { in: unique } },
    limit: unique.length,
    depth: 0,
  })
  return new Map(docs.map((doc) => [doc.id, doc]))
}

export const getPersonBySlug = cache(async (slug: string): Promise<Person | null> => {
  const payload = await getPayloadClient()
  const { docs } = await payload.find({
    collection: 'people',
    where: { slug: { equals: slug } },
    limit: 1,
    depth: 1,
  })
  return docs[0] ?? null
})

// Простой поиск по заголовку, подзаголовку и лиду. Полнотекстовый поиск
// PostgreSQL (с учётом словоформ) - следующим шагом.
export async function searchArticles(query: string): Promise<Article[]> {
  const q = query.trim()
  if (q.length < 2) return []
  return getArticles({
    where: {
      or: [{ title: { like: q } }, { subtitle: { like: q } }, { lead: { like: q } }],
    },
    limit: 30,
  })
}

// --- помощники для связей (на глубине 0 связь - это просто id) ---

export const asDoc = <T extends object>(value: number | T | null | undefined): T | null =>
  value && typeof value === 'object' ? value : null

export const asMedia = (value: number | Media | null | undefined) => asDoc<Media>(value)

export function articleHref(article: Pick<Article, 'slug' | 'rubric'>): string {
  const rubric = asDoc<Rubric>(article.rubric)
  return rubric
    ? `/${rubric.slug}/${article.slug}`
    : `/search?q=${encodeURIComponent(article.slug)}`
}
