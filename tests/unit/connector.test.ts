// Коннектор для чатов: проверки без базы.
import { describe, expect, it } from 'vitest'

import { grantedScope, isAllowedRedirectUri } from '@/connector/config'
import { randomToken, sha256, verifyPkce, verifySecret } from '@/connector/crypto'
import { readClientCredentials, withParams } from '@/connector/oauth'
import { safePath } from '@/connector/preview'
import { rateLimited, resetRateLimits } from '@/connector/rateLimit'
import { RESERVED_SLUGS } from '@/lib/slugify'

describe('PKCE (RFC 7636)', () => {
  // пример из приложения B стандарта
  const verifier = 'dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk'
  const challenge = 'E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM'

  it('верный секрет проходит', () => {
    expect(verifyPkce(verifier, challenge)).toBe(true)
  })

  it('чужой или испорченный секрет - нет', () => {
    expect(verifyPkce(`${verifier.slice(0, -1)}A`, challenge)).toBe(false)
    expect(verifyPkce('short', challenge)).toBe(false)
    expect(verifyPkce(`${verifier} `, challenge)).toBe(false)
  })
})

describe('права подключения (scope)', () => {
  it('всегда content; offline_access - если чат просил', () => {
    expect(grantedScope(null)).toBe('content')
    expect(grantedScope('content')).toBe('content')
    expect(grantedScope('content offline_access')).toBe('content offline_access')
    expect(grantedScope('offline_access')).toBe('content offline_access')
  })

  it('чужие права не выдаются', () => {
    expect(grantedScope('admin users:write')).toBe('content')
    expect(grantedScope('offline_access admin')).toBe('content offline_access')
  })
})

describe('ключи и хеши', () => {
  it('ключи случайные и достаточно длинные', () => {
    const a = randomToken()
    expect(a).toMatch(/^[A-Za-z0-9_-]{43}$/)
    expect(randomToken()).not.toBe(a)
  })

  it('секрет сверяется с хешем', () => {
    expect(verifySecret('abc', sha256('abc'))).toBe(true)
    expect(verifySecret('abd', sha256('abc'))).toBe(false)
  })
})

describe('адреса возврата чатов', () => {
  it('https и localhost разрешены', () => {
    expect(isAllowedRedirectUri('https://claude.ai/api/mcp/auth_callback')).toBe(true)
    expect(isAllowedRedirectUri('https://chatgpt.com/connector_platform_oauth_redirect')).toBe(true)
    expect(isAllowedRedirectUri('http://localhost:6274/oauth/callback')).toBe(true)
    expect(isAllowedRedirectUri('http://127.0.0.1:33418/callback')).toBe(true)
  })

  it('чужие сайты, http, схемы и мусор - нет', () => {
    expect(isAllowedRedirectUri('https://evil.example/callback')).toBe(false)
    expect(isAllowedRedirectUri('https://claude.ai.evil.example/cb')).toBe(false)
    expect(isAllowedRedirectUri('https://user@claude.ai/cb')).toBe(false)
    expect(isAllowedRedirectUri('http://claude.ai/cb')).toBe(false)
    expect(isAllowedRedirectUri('http://evil.example/callback')).toBe(false)
    expect(isAllowedRedirectUri('javascript:alert(1)')).toBe(false)
    expect(isAllowedRedirectUri('https://claude.ai/cb#frag')).toBe(false)
    expect(isAllowedRedirectUri('not a url')).toBe(false)
  })

  it('параметры добавляются к адресу возврата', () => {
    const url = new URL(
      withParams('https://claude.ai/cb?x=1', { code: 'abc', state: 's t', skip: null }),
    )
    expect(url.searchParams.get('x')).toBe('1')
    expect(url.searchParams.get('code')).toBe('abc')
    expect(url.searchParams.get('state')).toBe('s t')
    expect(url.searchParams.has('skip')).toBe(false)
  })
})

it('дополнительные адреса возврата - из настроек', () => {
  process.env.CONNECTOR_REDIRECT_HOSTS = 'example.org, other.test'
  try {
    expect(isAllowedRedirectUri('https://example.org/cb')).toBe(true)
    expect(isAllowedRedirectUri('https://other.test/cb')).toBe(true)
  } finally {
    delete process.env.CONNECTOR_REDIRECT_HOSTS
  }
  expect(isAllowedRedirectUri('https://example.org/cb')).toBe(false)
})

describe('программа называет себя', () => {
  it('из заголовка Basic', () => {
    const header = `Basic ${Buffer.from('pd_client_1:se%3Acret').toString('base64')}`
    expect(readClientCredentials(new URLSearchParams(), header)).toEqual({
      clientId: 'pd_client_1',
      clientSecret: 'se:cret',
    })
  })

  it('из тела запроса', () => {
    expect(readClientCredentials(new URLSearchParams('client_id=a&client_secret=b'), null)).toEqual(
      {
        clientId: 'a',
        clientSecret: 'b',
      },
    )
  })
})

describe('предпросмотр: только адреса сайта', () => {
  it('обычные адреса', () => {
    expect(safePath('/moda/statya')).toBe('/moda/statya')
    expect(safePath('/issues/dekabr-2026?x=1')).toBe('/issues/dekabr-2026?x=1')
  })

  it('уводящие на другие сайты - нет', () => {
    for (const bad of [
      '//evil.example',
      '/\\evil.example',
      'https://evil.example',
      'evil',
      '',
      null,
      '/a\nb',
    ]) {
      expect(safePath(bad)).toBeNull()
    }
  })
})

describe('ограничение частоты', () => {
  it('после лимита - отказ, у других адресов - свой счёт', () => {
    resetRateLimits()
    for (let i = 0; i < 3; i += 1) expect(rateLimited('t:1', 3, 60)).toBe(false)
    expect(rateLimited('t:1', 3, 60)).toBe(true)
    expect(rateLimited('t:2', 3, 60)).toBe(false)
  })
})

it('адреса коннектора нельзя занять рубрикой или страницей', () => {
  expect(RESERVED_SLUGS).toContain('mcp')
  expect(RESERVED_SLUGS).toContain('oauth')
  expect(RESERVED_SLUGS).toContain('preview')
})
