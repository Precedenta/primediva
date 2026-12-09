// Данные для страниц сайта. Посетителям - только опубликованное.
// Черновики видны лишь сотрудникам в режиме предпросмотра (/preview).
import configPromise from '@payload-config'
import { draftMode, headers } from 'next/headers'
import { getPayload, type Where } from 'payload'
import { cache } from 'react'

import type { Article, Issue, Media, Page, Person, Rubric } from '@/payload-types'

export const getPayloadClient = () => getPayload({ config: configPromise })

const published: Where = { _status: { equals: 'published' } }
const and = (...conditions: Where[]): Where => ({ and: conditions })

// Предпросмотр включён (подписанная кука Next.js) и сотрудник вошёл в админку.
export const isPreview = cache(async (): Promise<boolean> => {
  if (!(await draftMode()).isEnabled) return false
  const payload = await getPayloadClient()
  const { user } = await payload.auth({ headers: await headers() })
  return Boolean(user)
})

// Условие для одного документа по адресу: в предпросмотре - последняя
// версия, включая черновик.
async function bySlug(slug: string) {
  const preview = await isPreview()
  const where: Where = { slug: { equals: slug } }
  return { where: preview ? where : and(published, where), draft: preview }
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
  const { docs } = await payload.find({ collection: 'rubrics', sort: 'order', limit: 100, depth: 0 })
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

export async function getIssues({ limit = 24, excludeId }: { limit?: number; excludeId?: number } = {}) {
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
  const payload = await getPayloadClient()
  const { docs } = await payload.find({
    collection: 'issues',
    ...(await bySlug(slug)),
    limit: 1,
    depth: 1,
  })
  return docs[0] ?? null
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
  const payload = await getPayloadClient()
  const { docs } = await payload.find({
    collection: 'articles',
    ...(await bySlug(slug)),
    limit: 1,
    depth: 2,
  })
  return docs[0] ?? null
})

export const getPageBySlug = cache(async (slug: string): Promise<Page | null> => {
  const payload = await getPayloadClient()
  const { docs } = await payload.find({
    collection: 'pages',
    ...(await bySlug(slug)),
    limit: 1,
    depth: 1,
  })
  return docs[0] ?? null
})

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
  return rubric ? `/${rubric.slug}/${article.slug}` : `/search?q=${encodeURIComponent(article.slug)}`
}
