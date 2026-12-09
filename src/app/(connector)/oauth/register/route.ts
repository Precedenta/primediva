// Регистрация чата (RFC 7591). Чат сообщает своё название и адреса возврата.
import configPromise from '@payload-config'
import { getPayload } from 'payload'

import { json, oauthError, preflight } from '@/connector/http'
import { registerClient } from '@/connector/oauth'
import { clientIp, rateLimited } from '@/connector/rateLimit'

export const dynamic = 'force-dynamic'

export async function POST(request: Request) {
  if (rateLimited(`register:${clientIp(request.headers)}`, 20, 60 * 60)) {
    return oauthError('slow_down', 'Слишком много регистраций, попробуйте через час.', 429)
  }
  const text = await request.text()
  if (text.length > 20_000) return oauthError('invalid_client_metadata', 'Слишком большой запрос.')
  let body: unknown
  try {
    body = JSON.parse(text)
  } catch {
    return oauthError('invalid_client_metadata', 'Ожидается JSON.')
  }
  const payload = await getPayload({ config: configPromise })
  const result = await registerClient(payload, body)
  if (!result.ok) return oauthError(result.error, result.description, result.status)
  return json(result.client, { status: 201 })
}

export const OPTIONS = preflight
