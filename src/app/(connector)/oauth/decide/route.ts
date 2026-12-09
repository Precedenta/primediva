// Ответ сотрудника со страницы согласия: «Разрешить» или «Отказать».
import configPromise from '@payload-config'
import { getPayload } from 'payload'

import { siteOrigin } from '@/connector/config'
import { approveAuthorization, checkAuthorizeRequest, denyAuthorization } from '@/connector/oauth'
import { clientIp, rateLimited } from '@/connector/rateLimit'

export const dynamic = 'force-dynamic'

const text = (body: string, status: number) =>
  new Response(body, {
    status,
    headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' },
  })

const seeOther = (location: string) =>
  new Response(null, { status: 303, headers: { Location: location, 'Cache-Control': 'no-store' } })

export async function POST(request: Request) {
  // Форма отправляется только со страницы сайта (защита от подделки запроса).
  if (request.headers.get('origin') !== siteOrigin())
    return text('Запрос отклонён: чужой источник.', 403)
  if (rateLimited(`decide:${clientIp(request.headers)}`, 30, 60))
    return text('Слишком много запросов.', 429)

  const form = await request.formData()
  const params: Record<string, string> = {}
  for (const [key, value] of form.entries()) if (typeof value === 'string') params[key] = value

  const payload = await getPayload({ config: configPromise })
  const { user } = await payload.auth({ headers: request.headers })
  if (!user) return text('Нужно войти в админку сайта и повторить подключение.', 401)

  const check = await checkAuthorizeRequest(payload, params)
  if (!check.ok) return 'fatal' in check ? text(check.fatal, 400) : seeOther(check.redirect)

  if (params.decision !== 'allow') return seeOther(denyAuthorization(check))
  return seeOther(await approveAuthorization(payload, check, user))
}
