// Выдача и обновление ключей доступа для чата (OAuth 2.1).
import configPromise from '@payload-config'
import { getPayload } from 'payload'

import { json, oauthError, preflight } from '@/connector/http'
import { exchangeToken } from '@/connector/oauth'
import { clientIp, rateLimited } from '@/connector/rateLimit'

export const dynamic = 'force-dynamic'

async function readForm(request: Request): Promise<URLSearchParams | null> {
  const type = request.headers.get('content-type') ?? ''
  const text = await request.text()
  if (text.length > 10_000) return null
  if (type.includes('application/json')) {
    try {
      const body = JSON.parse(text) as Record<string, unknown>
      return new URLSearchParams(
        Object.entries(body).filter(
          (entry): entry is [string, string] => typeof entry[1] === 'string',
        ),
      )
    } catch {
      return null
    }
  }
  return new URLSearchParams(text)
}

export async function POST(request: Request) {
  if (rateLimited(`token:${clientIp(request.headers)}`, 60, 60)) {
    return oauthError('slow_down', 'Слишком много запросов, попробуйте через минуту.', 429)
  }
  const form = await readForm(request)
  if (!form)
    return oauthError('invalid_request', 'Ожидается форма application/x-www-form-urlencoded.')

  const payload = await getPayload({ config: configPromise })
  const result = await exchangeToken(payload, form, request.headers.get('authorization'))
  if (!result.ok) {
    const headers: Record<string, string> =
      result.error === 'invalid_client' ? { 'WWW-Authenticate': 'Basic realm="primediva"' } : {}
    return oauthError(result.error, result.description, result.status, headers)
  }
  return json(result.tokens, { headers: { Pragma: 'no-cache' } })
}

export const OPTIONS = preflight
