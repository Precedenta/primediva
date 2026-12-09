// Настройки коннектора для чатов (Claude, ChatGPT): адреса и сроки.

// Адрес сайта без «/» на конце: https://primediva.ru
export function siteOrigin(): string {
  const url = process.env.SERVER_URL || 'http://localhost:3000'
  return new URL(url).origin
}

// Адрес коннектора, который вставляют в настройки чата.
export const mcpResource = () => `${siteOrigin()}/mcp`

export const SCOPE = 'content'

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

// Куда можно возвращать после входа: только https, а для программ
// на компьютере (например, Claude Code) - http на localhost.
export function isAllowedRedirectUri(value: string): boolean {
  let url: URL
  try {
    url = new URL(value)
  } catch {
    return false
  }
  if (url.hash) return false
  if (url.protocol === 'https:') return true
  return url.protocol === 'http:' && ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname)
}
