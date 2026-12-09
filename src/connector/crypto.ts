// Случайные токены, хеши и проверка PKCE для входа чатов (OAuth 2.1).
// В базе хранятся только хеши токенов: утечка базы не даёт доступа.
import { createHash, randomBytes, timingSafeEqual } from 'node:crypto'

export const randomToken = (bytes = 32) => randomBytes(bytes).toString('base64url')

export const sha256 = (value: string) => createHash('sha256').update(value).digest('hex')

const base64urlSha256 = (value: string) => createHash('sha256').update(value).digest('base64url')

function safeEqual(a: string, b: string) {
  const left = Buffer.from(a)
  const right = Buffer.from(b)
  return left.length === right.length && timingSafeEqual(left, right)
}

// PKCE: чат при входе присылает хеш секрета (challenge), при обмене кода -
// сам секрет (verifier). Поддерживаем только S256 (OAuth 2.1).
export function verifyPkce(verifier: string, challenge: string): boolean {
  // RFC 7636: 43-128 символов из [A-Za-z0-9-._~]
  if (!/^[A-Za-z0-9\-._~]{43,128}$/.test(verifier)) return false
  return safeEqual(base64urlSha256(verifier), challenge)
}

export function verifySecret(secret: string, hash: string): boolean {
  return safeEqual(sha256(secret), hash)
}
