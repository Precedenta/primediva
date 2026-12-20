// Адрес коннектора для чатов: https://primediva.ru/mcp
// Протокол MCP (Streamable HTTP) без сессий: каждый запрос самостоятельный,
// вход по ключу из OAuth в заголовке Authorization.
import { WebStandardStreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js'
import configPromise from '@payload-config'
import { getPayload } from 'payload'

import { mcpResource, SCOPE } from '@/connector/config'
import { CORS_HEADERS, json, preflight } from '@/connector/http'
import { protectedResourceMetadataUrl } from '@/connector/metadata'
import { authenticateAccessToken } from '@/connector/oauth'
import { createMcpServer } from '@/connector/server'

export const dynamic = 'force-dynamic'
// Ответ инструмента может готовиться несколько секунд (большие материалы).
export const maxDuration = 60

function unauthorized(error?: 'invalid_token') {
  const params = [
    `resource_metadata="${protectedResourceMetadataUrl()}"`,
    `scope="${SCOPE}"`,
    ...(error
      ? [`error="${error}"`, 'error_description="The access token is invalid or expired"']
      : []),
  ]
  return json(
    {
      jsonrpc: '2.0',
      error: { code: -32001, message: 'Нужен вход: подключите коннектор в настройках чата.' },
      id: null,
    },
    { status: 401, headers: { 'WWW-Authenticate': `Bearer ${params.join(', ')}` } },
  )
}

async function handle(request: Request) {
  const header = request.headers.get('authorization') ?? ''
  const match = /^Bearer\s+(\S+)$/i.exec(header)
  if (!match) return unauthorized()

  const payload = await getPayload({ config: configPromise })
  const auth = await authenticateAccessToken(payload, match[1])
  if (!auth) return unauthorized('invalid_token')

  // Сессий и отдельного потока событий нет: только POST.
  if (request.method !== 'POST') {
    return json(
      { jsonrpc: '2.0', error: { code: -32000, message: 'Method not allowed' }, id: null },
      { status: 405, headers: { Allow: 'POST, OPTIONS' } },
    )
  }

  const server = createMcpServer(payload, auth.user)
  const transport = new WebStandardStreamableHTTPServerTransport({
    sessionIdGenerator: undefined,
    enableJsonResponse: true,
  })
  await server.connect(transport)
  try {
    const response = await transport.handleRequest(request, {
      authInfo: {
        token: match[1],
        clientId: String(auth.session.client ?? ''),
        scopes: (auth.session.scope || SCOPE).split(' '),
        resource: new URL(mcpResource()),
        extra: { userId: auth.user.id },
      },
    })
    const headers = new Headers(response.headers)
    for (const [key, value] of Object.entries(CORS_HEADERS)) headers.set(key, value)
    return new Response(response.body, {
      status: response.status,
      statusText: response.statusText,
      headers,
    })
  } finally {
    // без сессий: сервер и транспорт живут один запрос
    void transport.close()
    void server.close()
  }
}

export const POST = handle
export const GET = handle
export const DELETE = handle
export const OPTIONS = preflight
