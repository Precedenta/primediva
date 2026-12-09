// Предпросмотр черновиков: /preview?path=/moda/slug
// Только для сотрудников, вошедших в админку. Включает режим черновиков
// Next.js (подписанная кука) и открывает страницу сайта.
import configPromise from '@payload-config'
import { draftMode } from 'next/headers'
import { redirect } from 'next/navigation'
import { getPayload } from 'payload'

import { safePath } from '@/connector/preview'

export const dynamic = 'force-dynamic'

export async function GET(request: Request) {
  const path = safePath(new URL(request.url).searchParams.get('path'))
  if (!path) return new Response('Неверный адрес предпросмотра.', { status: 400 })

  const payload = await getPayload({ config: configPromise })
  const { user } = await payload.auth({ headers: request.headers })
  if (!user) {
    redirect(
      `/admin/login?redirect=${encodeURIComponent(`/preview?path=${encodeURIComponent(path)}`)}`,
    )
  }

  ;(await draftMode()).enable()
  redirect(path)
}
