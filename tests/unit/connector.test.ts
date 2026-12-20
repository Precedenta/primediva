// Коннектор для чатов: проверки без базы.
import { describe, expect, it } from 'vitest'

import { grantedScope, isAllowedRedirectUri } from '@/connector/config'
import { randomToken, sha256, verifyPkce, verifySecret } from '@/connector/crypto'
import { readClientCredentials, withParams } from '@/connector/oauth'
import { downloadPhoto, inspectPhoto, isPublicAddress, photoFileName } from '@/connector/photos'
import { safePath } from '@/connector/preview'
import { createShareToken, readShareToken } from '@/connector/share'
import { richTextIsEmpty, richTextLinks } from '@/connector/check'
import { parseMoscowTime } from '@/connector/tools/versions'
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

describe('фото из чата: куда можно ходить', () => {
  it('внутренние и служебные адреса запрещены', () => {
    for (const ip of [
      '127.0.0.1',
      '10.1.2.3',
      '172.20.0.5',
      '192.168.1.1',
      '169.254.169.254',
      '100.64.0.1',
      '0.0.0.0',
      '::1',
      '::',
      'fd00::1',
      'fe80::1',
      '::ffff:127.0.0.1',
      'not-an-ip',
    ]) {
      expect(isPublicAddress(ip), ip).toBe(false)
    }
  })

  it('обычные адреса в интернете разрешены', () => {
    for (const ip of ['93.184.216.34', '77.88.55.88', '2a02:6b8::2:242']) {
      expect(isPublicAddress(ip), ip).toBe(true)
    }
  })

  it('только https и без внутренних адресов - ещё до скачивания', async () => {
    await expect(downloadPhoto('http://example.com/a.jpg')).rejects.toThrow('https://')
    await expect(downloadPhoto('ftp://example.com/a.jpg')).rejects.toThrow('https://')
    await expect(downloadPhoto('не ссылка')).rejects.toThrow('Это не ссылка')
    await expect(downloadPhoto('https://user:pw@example.com/a.jpg')).rejects.toThrow('логином')
    await expect(downloadPhoto('https://127.0.0.1/a.jpg')).rejects.toThrow('не в интернет')
    await expect(downloadPhoto('https://[::1]/a.jpg')).rejects.toThrow('не в интернет')
    await expect(downloadPhoto('https://localhost/a.jpg')).rejects.toThrow('не в интернет')
  })
})

describe('фото из чата: что внутри файла', () => {
  it('тип - по содержимому; маленькое фото - с предупреждением', async () => {
    const sharp = (await import('sharp')).default
    const small = await sharp({
      create: { width: 400, height: 300, channels: 3, background: '#cccccc' },
    })
      .png()
      .toBuffer()
    const info = await inspectPhoto(small)
    expect(info).toMatchObject({ mimetype: 'image/png', ext: 'png', width: 400, height: 300 })
    expect(info.warnings[0]).toContain('маленькое')
  })

  it('не картинка и SVG - отказ', async () => {
    await expect(inspectPhoto(Buffer.from('<html></html>'))).rejects.toThrow('Это не фото')
    const svg = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="10" height="10"/>')
    await expect(inspectPhoto(svg)).rejects.toThrow()
  })

  it('имя файла латиницей', () => {
    expect(photoFileName('jpg', 'Анна в студии.JPG')).toBe('anna-v-studii.jpg')
    expect(photoFileName('webp', null, '/images/2026/IMG_0042.jpeg')).toBe('img-0042.webp')
    expect(photoFileName('png', '', '/', 'Показ Dior')).toBe('pokaz-dior.png')
    expect(photoFileName('png', '***')).toBe('photo.png')
  })
})

describe('ссылка на предпросмотр на 24 часа', () => {
  process.env.PAYLOAD_SECRET ||= 'unit-test-secret'
  const grant = { collection: 'articles' as const, id: 42, user: 3 }

  it('читается, пока не истекла', () => {
    const now = Date.now()
    const { token, expiresAt } = createShareToken(grant, now)
    expect(expiresAt).toBe(now + 24 * 60 * 60 * 1000)
    expect(readShareToken(token, now + 1000)).toEqual({ ...grant, expiresAt })
    expect(readShareToken(token, expiresAt + 1)).toBeNull()
  })

  it('подделка и мусор не проходят', () => {
    const { token } = createShareToken(grant)
    const [body, signature] = token.split('.')
    const forged = Buffer.from(
      JSON.stringify({ c: 'articles', i: 43, u: 3, e: Date.now() + 1e9 }),
    ).toString('base64url')
    expect(readShareToken(`${forged}.${signature}`)).toBeNull()
    const flipped = signature.endsWith('A') ? 'B' : 'A'
    expect(readShareToken(`${body}.${signature.slice(0, -1)}${flipped}`)).toBeNull()
    expect(readShareToken(`${token}.x`)).toBeNull()
    expect(readShareToken('')).toBeNull()
    expect(readShareToken(null)).toBeNull()
    expect(readShareToken('abc')).toBeNull()
  })
})

describe('проверка черновика: текст редактора', () => {
  const doc = (children: unknown[]) => ({ root: { type: 'root', children } })

  it('пустой текст', () => {
    expect(richTextIsEmpty(null)).toBe(true)
    expect(
      richTextIsEmpty(doc([{ type: 'paragraph', children: [{ type: 'text', text: '  ' }] }])),
    ).toBe(true)
    expect(
      richTextIsEmpty(doc([{ type: 'paragraph', children: [{ type: 'text', text: 'Да' }] }])),
    ).toBe(false)
  })

  it('внешние ссылки, внутренние - пропускаются', () => {
    const value = doc([
      {
        type: 'paragraph',
        children: [
          { type: 'link', fields: { linkType: 'custom', url: ' https://a.ru/x ' }, children: [] },
          { type: 'autolink', fields: { url: 'https://b.ru' }, children: [] },
          { type: 'link', fields: { linkType: 'internal', doc: { value: 1 } }, children: [] },
        ],
      },
    ])
    expect(richTextLinks(value)).toEqual(['https://a.ru/x', 'https://b.ru'])
  })
})

describe('время для расписания', () => {
  const now = Date.parse('2026-12-20T09:00:00Z')

  it('без пояса - по Москве', () => {
    expect(parseMoscowTime('2026-12-24T10:00', now).toISOString()).toBe('2026-12-24T07:00:00.000Z')
    expect(parseMoscowTime('2026-12-24 10:00', now).toISOString()).toBe('2026-12-24T07:00:00.000Z')
    expect(parseMoscowTime('2026-12-24T10:00:00+05:00', now).toISOString()).toBe(
      '2026-12-24T05:00:00.000Z',
    )
  })

  it('прошлое, через год и мусор - нельзя', () => {
    expect(() => parseMoscowTime('2026-12-20T11:00', now)).toThrow('прошло')
    expect(() => parseMoscowTime('2028-01-01T10:00', now)).toThrow('год')
    expect(() => parseMoscowTime('завтра в 10', now)).toThrow('Не понял')
  })
})
