// Предпросмотр по ссылке на 24 часа, без входа в админку:
// /preview/share?t=<подписанная ссылка>. Включает режим черновиков Next.js
// и запоминает ссылку в куке: по ней виден только тот черновик, на который
// она выдана (src/lib/data.ts).
import configPromise from '@payload-config'
import { cookies, draftMode } from 'next/headers'
import { redirect } from 'next/navigation'
import { getPayload } from 'payload'

import { siteOrigin } from '@/connector/config'
import { readShareToken, SHARE_COOKIE } from '@/connector/share'
import { pathOf } from '@/connector/tools/lifecycle'
import type { Article, Issue, Page } from '@/payload-types'

export const dynamic = 'force-dynamic'

const expired = () =>
  new Response(
    '<!doctype html><meta charset="utf-8"><meta name="robots" content="noindex">' +
      '<title>Ссылка не действует</title>' +
      '<p style="font:18px/1.5 sans-serif;max-width:32em;margin:15vh auto;padding:0 1em">' +
      'Ссылка на предпросмотр устарела или неверна. Попросите в чате новую (она действует 24 часа) ' +
      'или откройте черновик в админке сайта.</p>',
    {
      status: 410,
      headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' },
    },
  )

export async function GET(request: Request) {
  const token = new URL(request.url).searchParams.get('t')
  const grant = readShareToken(token)
  if (!grant || !token) return expired()

  const payload = await getPayload({ config: configPromise })
  const user = await payload.findByID({
    collection: 'users',
    id: grant.user,
    depth: 0,
    disableErrors: true,
  })
  if (!user) return expired()
  const doc = (await payload.findByID({
    collection: grant.collection,
    id: grant.id,
    draft: true,
    depth: 1,
    disableErrors: true,
    user,
    overrideAccess: false,
  })) as Article | Issue | Page | null
  const path = doc ? pathOf(grant.collection, doc) : null
  if (!path) return expired()

  ;(await draftMode()).enable()
  ;(await cookies()).set(SHARE_COOKIE, token, {
    httpOnly: true,
    secure: siteOrigin().startsWith('https:'),
    sameSite: 'lax',
    path: '/',
    maxAge: Math.max(1, Math.floor((grant.expiresAt - Date.now()) / 1000)),
  })
  redirect(path)
}
