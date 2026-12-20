// Настройки коннектора для чатов (Claude, ChatGPT): адреса и сроки.

// Адрес сайта без «/» на конце: https://primediva.ru
export function siteOrigin(): string {
  const url = process.env.SERVER_URL || 'http://localhost:3000'
  return new URL(url).origin
}

// Адрес коннектора, который вставляют в настройки чата.
export const mcpResource = () => `${siteOrigin()}/mcp`

export const SCOPE = 'content'
// Чат просит offline_access, чтобы получать ключ обновления: ChatGPT без
// этой строки в описании может «терять» подключение через час. Ключ
// обновления выдаётся всегда; offline_access лишь отражается в ответе.
export const OFFLINE_SCOPE = 'offline_access'
export const SCOPES_SUPPORTED = [SCOPE, OFFLINE_SCOPE]

// Какие права записать в подключение: всегда content, плюс offline_access,
// если чат его просил. Прочие запрошенные права не выдаются.
export function grantedScope(requested: string | null | undefined): string {
  const asked = (requested ?? '').split(/\s+/)
  return asked.includes(OFFLINE_SCOPE) ? `${SCOPE} ${OFFLINE_SCOPE}` : SCOPE
}

export const TTL = {
  // код входа живёт 10 минут и годится один раз
  code: 10 * 60,
  // ключ доступа - час, потом чат сам обновляет его
  access: 60 * 60,
  // ключ обновления - 60 дней; каждый раз выдаётся новый
  refresh: 60 * 24 * 60 * 60,
  // зарегистрированный, но ни разу не использованный чат удаляется через сутки
  unusedClient: 24 * 60 * 60,
} as const

// Куда можно возвращать после входа. Только чаты, которыми пользуется
// редакция (Claude, ChatGPT), и программы на своём компьютере (http на
// localhost, например Claude Code). Так чужой сайт не сможет выдать себя
// за «Claude» и получить доступ. Дополнительные адреса (через запятую) -
// в переменной CONNECTOR_REDIRECT_HOSTS.
export const DEFAULT_REDIRECT_HOSTS = ['claude.ai', 'claude.com', 'chatgpt.com', 'chat.openai.com']
const LOCAL_HOSTS = ['localhost', '127.0.0.1', '[::1]']

function allowedRedirectHosts(): string[] {
  const extra = (process.env.CONNECTOR_REDIRECT_HOSTS ?? '')
    .split(',')
    .map((host) => host.trim().toLowerCase())
    .filter(Boolean)
  return [...DEFAULT_REDIRECT_HOSTS, ...extra]
}

export function isAllowedRedirectUri(value: string): boolean {
  let url: URL
  try {
    url = new URL(value)
  } catch {
    return false
  }
  if (url.hash || url.username || url.password) return false
  if (LOCAL_HOSTS.includes(url.hostname))
    return url.protocol === 'http:' || url.protocol === 'https:'
  return url.protocol === 'https:' && allowedRedirectHosts().includes(url.hostname)
}
