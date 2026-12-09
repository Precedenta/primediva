// Ответы для адресов входа и коннектора.

// Чаты обращаются со своих серверов, но некоторые программы (например,
// проверочный MCP Inspector) - из браузера. Куки здесь не используются,
// вход только по ключу в заголовке, поэтому открытый CORS безопасен.
export const CORS_HEADERS: Record<string, string> = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, DELETE, OPTIONS',
  'Access-Control-Allow-Headers':
    'Authorization, Content-Type, Accept, Mcp-Session-Id, Mcp-Protocol-Version, Last-Event-ID',
  'Access-Control-Expose-Headers': 'WWW-Authenticate, Mcp-Session-Id, Mcp-Protocol-Version',
  'Access-Control-Max-Age': '86400',
}

export function json(
  body: unknown,
  init: { status?: number; headers?: Record<string, string> } = {},
) {
  return new Response(JSON.stringify(body), {
    status: init.status ?? 200,
    headers: {
      'Content-Type': 'application/json',
      'Cache-Control': 'no-store',
      ...CORS_HEADERS,
      ...init.headers,
    },
  })
}

// Ошибка в формате OAuth (RFC 6749, раздел 5.2).
export function oauthError(
  error: string,
  description: string,
  status = 400,
  headers?: Record<string, string>,
) {
  return json({ error, error_description: description }, { status, headers })
}

export const preflight = () => new Response(null, { status: 204, headers: CORS_HEADERS })
