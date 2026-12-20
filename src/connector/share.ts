// Ссылка на предпросмотр без входа в админку (решение владельца, декабрь
// 2026): чат не может войти на сайт, поэтому даёт редакции ссылку, которая
// 24 часа показывает один черновик - тот, на который выдана. Другие
// черновики по ней не видны. Ссылка подписана секретом сайта: подделать
// или продлить её нельзя; в базе ничего не хранится.
import { createHash, createHmac, timingSafeEqual } from 'node:crypto'

export const SHARE_TTL_SECONDS = 24 * 60 * 60
export const SHARE_COOKIE = 'pd_share'

export const SHARE_COLLECTIONS = ['articles', 'issues', 'pages'] as const
export type ShareCollection = (typeof SHARE_COLLECTIONS)[number]

export type ShareGrant = {
  collection: ShareCollection
  id: number
  // сотрудник, который выдал ссылку: удалён из пользователей - ссылка не работает
  user: number
  // до какого момента действует (мс)
  expiresAt: number
}

function key(): Buffer {
  const secret = process.env.PAYLOAD_SECRET
  if (!secret) throw new Error('PAYLOAD_SECRET не задан.')
  return createHash('sha256').update(`preview-share:${secret}`).digest()
}

const sign = (body: string) => createHmac('sha256', key()).update(body).digest('base64url')

export function createShareToken(
  grant: Omit<ShareGrant, 'expiresAt'>,
  now = Date.now(),
): { token: string; expiresAt: number } {
  const expiresAt = now + SHARE_TTL_SECONDS * 1000
  const body = Buffer.from(
    JSON.stringify({ c: grant.collection, i: grant.id, u: grant.user, e: expiresAt }),
  ).toString('base64url')
  return { token: `${body}.${sign(body)}`, expiresAt }
}

export function readShareToken(
  token: string | null | undefined,
  now = Date.now(),
): ShareGrant | null {
  if (!token || token.length > 512) return null
  const [body, signature, extra] = token.split('.')
  if (!body || !signature || extra !== undefined) return null
  const expected = Buffer.from(sign(body))
  const given = Buffer.from(signature)
  if (expected.length !== given.length || !timingSafeEqual(expected, given)) return null
  try {
    const data = JSON.parse(Buffer.from(body, 'base64url').toString('utf8')) as Record<
      string,
      unknown
    >
    const { c, i, u, e } = data
    if (!SHARE_COLLECTIONS.includes(c as ShareCollection)) return null
    if (!Number.isInteger(i) || !Number.isInteger(u) || typeof e !== 'number') return null
    if (e <= now) return null
    return { collection: c as ShareCollection, id: i as number, user: u as number, expiresAt: e }
  } catch {
    return null
  }
}

export const shareUrl = (origin: string, token: string) =>
  `${origin}/preview/share?t=${encodeURIComponent(token)}`
