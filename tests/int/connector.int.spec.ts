// Коннектор для чатов на настоящей PostgreSQL: вход по OAuth целиком
// (регистрация -> согласие -> ключи -> обновление -> отзыв) и инструменты
// от имени сотрудника. Запускается в CI.
import { createHash } from 'node:crypto'

import config from '@payload-config'
import { getPayload, type Payload } from 'payload'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { GET as authServerMetadata } from '@/app/(connector)/.well-known/oauth-authorization-server/[[...issuer]]/route'
import { GET as resourceMetadata } from '@/app/(connector)/.well-known/oauth-protected-resource/[[...resource]]/route'
import { POST as mcpPost } from '@/app/(connector)/mcp/route'
import { POST as registerPost } from '@/app/(connector)/oauth/register/route'
import { POST as tokenPost } from '@/app/(connector)/oauth/token/route'
import { mcpResource, siteOrigin } from '@/connector/config'
import { randomToken } from '@/connector/crypto'
import { approveAuthorization, checkAuthorizeRequest } from '@/connector/oauth'
import { resetRateLimits } from '@/connector/rateLimit'
import type { User } from '@/payload-types'
import { placeholderJpeg } from '@/seed/images'

let payload: Payload
let admin: User
let editor: User
let rubric: { id: number; slug: string }
let mediaId: number
const uid = Date.now().toString(36)
const REDIRECT = 'https://claude.ai/api/mcp/auth_callback'

type Cleanup = { collection: 'articles' | 'rubrics' | 'media' | 'users' | 'people'; id: number }
const cleanup: Cleanup[] = []

const challengeOf = (verifier: string) => createHash('sha256').update(verifier).digest('base64url')

async function register(body: Record<string, unknown>) {
  const response = await registerPost(
    new Request(`${siteOrigin()}/oauth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    }),
  )
  return { status: response.status, body: (await response.json()) as Record<string, string> }
}

async function token(form: Record<string, string>, headers: Record<string, string> = {}) {
  const response = await tokenPost(
    new Request(`${siteOrigin()}/oauth/token`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded', ...headers },
      body: new URLSearchParams(form).toString(),
    }),
  )
  return { status: response.status, body: (await response.json()) as Record<string, string> }
}

// Полный вход: регистрация чата, согласие сотрудника, обмен кода на ключи.
async function connect() {
  const { body: client } = await register({ client_name: 'Claude', redirect_uris: [REDIRECT] })
  const verifier = randomToken(48)
  const check = await checkAuthorizeRequest(
    payload,
    new URLSearchParams({
      response_type: 'code',
      client_id: client.client_id,
      redirect_uri: REDIRECT,
      code_challenge: challengeOf(verifier),
      code_challenge_method: 'S256',
      state: 'xyz',
      resource: mcpResource(),
    }),
  )
  if (!check.ok) throw new Error(JSON.stringify(check))
  const back = new URL(await approveAuthorization(payload, check, editor))
  const code = back.searchParams.get('code') as string
  const tokens = await token({
    grant_type: 'authorization_code',
    code,
    code_verifier: verifier,
    client_id: client.client_id,
    redirect_uri: REDIRECT,
    resource: mcpResource(),
  })
  return { client, verifier, code, back, tokens }
}

let rpcId = 0
async function mcp(accessToken: string, method: string, params: Record<string, unknown> = {}) {
  rpcId += 1
  const response = await mcpPost(
    new Request(`${siteOrigin()}/mcp`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
        Accept: 'application/json, text/event-stream',
        'MCP-Protocol-Version': '2025-06-18',
      },
      body: JSON.stringify({ jsonrpc: '2.0', id: rpcId, method, params }),
    }),
  )
  return { status: response.status, headers: response.headers, body: await response.json() }
}

async function tool(accessToken: string, name: string, args: Record<string, unknown> = {}) {
  const { body } = await mcp(accessToken, 'tools/call', { name, arguments: args })
  if (body.error) throw new Error(JSON.stringify(body.error))
  const text = body.result.content[0].text as string
  let data: Record<string, unknown> = {}
  try {
    data = JSON.parse(text)
  } catch {
    // ошибка - обычный текст
  }
  return { isError: Boolean(body.result.isError), text, data }
}

let access = ''

beforeAll(async () => {
  resetRateLimits()
  payload = await getPayload({ config })
  // Сначала администратор: первый пользователь в пустой базе всегда становится им.
  admin = await payload.create({
    collection: 'users',
    data: { email: `admin-${uid}@test.local`, password: `Pw-${uid}-admin-long`, role: 'admin' },
  })
  cleanup.push({ collection: 'users', id: admin.id })
  editor = await payload.create({
    collection: 'users',
    data: {
      email: `editor-${uid}@test.local`,
      password: `Pw-${uid}-long-enough`,
      name: 'Редактор',
      role: 'editor',
    },
  })
  cleanup.push({ collection: 'users', id: editor.id })
  expect(editor.role).toBe('editor')
  const created = await payload.create({
    collection: 'rubrics',
    data: { title: `Коннектор ${uid}`, slug: `connector-${uid}` },
  })
  rubric = { id: created.id, slug: created.slug }
  cleanup.push({ collection: 'rubrics', id: created.id })
  const data = await placeholderJpeg({ width: 400, height: 500, from: '#eeeeee', to: '#999999' })
  const media = await payload.create({
    collection: 'media',
    data: { alt: `Фото для коннектора ${uid}` },
    file: { data, mimetype: 'image/jpeg', name: `connector-${uid}.jpg`, size: data.length },
  })
  mediaId = media.id
  cleanup.push({ collection: 'media', id: media.id })

  const { tokens } = await connect()
  access = tokens.body.access_token
})

afterAll(async () => {
  await payload.delete({ collection: 'connector-sessions', where: { user: { equals: editor.id } } })
  for (const { collection, id } of cleanup.reverse()) {
    await payload.delete({ collection, id, trash: true }).catch(() => undefined)
  }
  await payload?.destroy()
})

describe('описание коннектора для чатов', () => {
  it('ресурс и сервер входа', async () => {
    const resource = await (await resourceMetadata()).json()
    expect(resource.resource).toBe(mcpResource())
    expect(resource.authorization_servers).toEqual([siteOrigin()])

    const server = await (await authServerMetadata()).json()
    expect(server.issuer).toBe(siteOrigin())
    expect(server.code_challenge_methods_supported).toEqual(['S256'])
    expect(server.registration_endpoint).toBe(`${siteOrigin()}/oauth/register`)
    // ChatGPT просит offline_access, чтобы не терять подключение через час
    expect(resource.scopes_supported).toEqual(['content', 'offline_access'])
    expect(server.scopes_supported).toEqual(['content', 'offline_access'])
  })

  it('без ключа - 401 с адресом описания', async () => {
    const response = await mcpPost(
      new Request(`${siteOrigin()}/mcp`, { method: 'POST', body: '{}' }),
    )
    expect(response.status).toBe(401)
    expect(response.headers.get('www-authenticate')).toContain(
      `resource_metadata="${siteOrigin()}/.well-known/oauth-protected-resource/mcp"`,
    )
  })

  it('с чужим ключом - 401 invalid_token', async () => {
    const { status, headers } = await mcp('pd_at_wrong', 'tools/list')
    expect(status).toBe(401)
    expect(headers.get('www-authenticate')).toContain('error="invalid_token"')
  })
})

describe('вход по OAuth', () => {
  it('регистрация: только безопасные адреса возврата', async () => {
    expect((await register({ redirect_uris: ['https://evil.example/cb'] })).status).toBe(400)
    expect((await register({ redirect_uris: [] })).status).toBe(400)
    const ok = await register({ client_name: 'ChatGPT', redirect_uris: [REDIRECT] })
    expect(ok.status).toBe(201)
    expect(ok.body.client_id).toMatch(/^pd_client_/)
    expect(ok.body.client_secret).toBeUndefined()
  })

  it('неизвестный чат и чужой адрес возврата - отказ без переадресации', async () => {
    const unknown = await checkAuthorizeRequest(payload, new URLSearchParams({ client_id: 'nope' }))
    expect(unknown).toMatchObject({ ok: false, fatal: expect.any(String) })

    const { body: client } = await register({ redirect_uris: [REDIRECT] })
    const wrong = await checkAuthorizeRequest(
      payload,
      new URLSearchParams({ client_id: client.client_id, redirect_uri: 'https://evil.example/cb' }),
    )
    expect(wrong).toMatchObject({ ok: false, fatal: expect.any(String) })
  })

  it('без PKCE - ошибка возвращается в чат', async () => {
    const { body: client } = await register({ redirect_uris: [REDIRECT] })
    const result = await checkAuthorizeRequest(
      payload,
      new URLSearchParams({
        client_id: client.client_id,
        redirect_uri: REDIRECT,
        response_type: 'code',
        state: 's',
      }),
    )
    expect(result.ok).toBe(false)
    const url = new URL((result as { redirect: string }).redirect)
    expect(url.origin + url.pathname).toBe(REDIRECT)
    expect(url.searchParams.get('error')).toBe('invalid_request')
    expect(url.searchParams.get('state')).toBe('s')
  })

  it('код выдаётся с state и iss, ключи - по верному секрету PKCE, код одноразовый', async () => {
    const { client, verifier, code, back, tokens } = await connect()
    expect(back.searchParams.get('state')).toBe('xyz')
    expect(back.searchParams.get('iss')).toBe(siteOrigin())
    expect(tokens.status).toBe(200)
    expect(tokens.body.token_type).toBe('Bearer')
    expect(tokens.body.access_token).toMatch(/^pd_at_/)
    expect(tokens.body.refresh_token).toMatch(/^pd_rt_/)

    const again = await token({
      grant_type: 'authorization_code',
      code,
      code_verifier: verifier,
      client_id: client.client_id,
    })
    expect(again.status).toBe(400)
    expect(again.body.error).toBe('invalid_grant')
  })

  it('неверный секрет PKCE или чужой чат - отказ', async () => {
    const { body: client } = await register({ redirect_uris: [REDIRECT] })
    const { body: other } = await register({ redirect_uris: [REDIRECT] })
    const verifier = randomToken(48)
    const check = await checkAuthorizeRequest(
      payload,
      new URLSearchParams({
        response_type: 'code',
        client_id: client.client_id,
        redirect_uri: REDIRECT,
        code_challenge: challengeOf(verifier),
        code_challenge_method: 'S256',
      }),
    )
    if (!check.ok) throw new Error('ожидался успешный запрос')
    const code = new URL(await approveAuthorization(payload, check, editor)).searchParams.get(
      'code',
    ) as string

    const wrongVerifier = await token({
      grant_type: 'authorization_code',
      code,
      code_verifier: randomToken(48),
      client_id: client.client_id,
    })
    expect(wrongVerifier.body.error).toBe('invalid_grant')
    const wrongClient = await token({
      grant_type: 'authorization_code',
      code,
      code_verifier: verifier,
      client_id: other.client_id,
    })
    expect(wrongClient.body.error).toBe('invalid_grant')
    const right = await token({
      grant_type: 'authorization_code',
      code,
      code_verifier: verifier,
      client_id: client.client_id,
    })
    expect(right.status).toBe(200)
  })

  it('программа с секретом без секрета не получает ключи', async () => {
    const { body: client } = await register({
      redirect_uris: [REDIRECT],
      token_endpoint_auth_method: 'client_secret_post',
    })
    expect(client.client_secret).toMatch(/^pd_secret_/)
    const result = await token({
      grant_type: 'refresh_token',
      refresh_token: 'x',
      client_id: client.client_id,
    })
    expect(result.status).toBe(401)
    expect(result.body.error).toBe('invalid_client')
  })

  it('обновление ключей: старые перестают работать', async () => {
    const { client, tokens } = await connect()
    const refreshed = await token({
      grant_type: 'refresh_token',
      refresh_token: tokens.body.refresh_token,
      client_id: client.client_id,
    })
    expect(refreshed.status).toBe(200)
    expect(refreshed.body.access_token).not.toBe(tokens.body.access_token)

    expect((await mcp(tokens.body.access_token, 'tools/list')).status).toBe(401)
    expect((await mcp(refreshed.body.access_token, 'tools/list')).status).toBe(200)
    const reuse = await token({
      grant_type: 'refresh_token',
      refresh_token: tokens.body.refresh_token,
      client_id: client.client_id,
    })
    expect(reuse.body.error).toBe('invalid_grant')
  })

  it('удаление подключения в админке отключает чат', async () => {
    const { tokens } = await connect()
    expect((await mcp(tokens.body.access_token, 'tools/list')).status).toBe(200)
    const { docs } = await payload.find({
      collection: 'connector-sessions',
      where: { user: { equals: editor.id } },
      sort: '-createdAt',
      limit: 1,
    })
    await payload.delete({ collection: 'connector-sessions', id: docs[0].id })
    expect((await mcp(tokens.body.access_token, 'tools/list')).status).toBe(401)
  })

  it('подключения видит только администратор, и без хешей ключей', async () => {
    const asEditor = { ...editor, collection: 'users' as const }
    await expect(
      payload.find({ collection: 'connector-sessions', overrideAccess: false, user: asEditor }),
    ).rejects.toThrow()

    const { docs } = await payload.find({
      collection: 'connector-sessions',
      where: { user: { equals: editor.id } },
      overrideAccess: false,
      user: { ...admin, collection: 'users' },
    })
    expect(docs.length).toBeGreaterThan(0)
    for (const doc of docs) {
      expect(doc).not.toHaveProperty('accessHash')
      expect(doc).not.toHaveProperty('refreshHash')
      expect(doc).not.toHaveProperty('codeHash')
    }
  })
})

describe('инструменты от имени сотрудника', () => {
  it('подключение отдаёт правила и только разрешённые инструменты', async () => {
    const init = await mcp(access, 'initialize', {
      protocolVersion: '2025-06-18',
      capabilities: {},
      clientInfo: { name: 'test', version: '1' },
    })
    expect(init.body.result.serverInfo.name).toBe('primediva')
    expect(init.body.result.instructions).toContain('Тексты редакции не изменять')

    const list = await mcp(access, 'tools/list')
    const names = (list.body.result.tools as { name: string }[]).map((t) => t.name).sort()
    expect(names).toEqual(
      [
        'create_article',
        'get_article',
        'get_issue',
        'get_page',
        'get_preview_link',
        'list_articles',
        'list_items',
        'move_to_trash',
        'publish',
        'restore_from_trash',
        'save_brand',
        'save_issue',
        'save_page',
        'save_person',
        'save_rubric',
        'site_overview',
        'unpublish',
        'update_article',
        'update_media_info',
      ].sort(),
    )
    expect(names.some((name) => /user|setting|global|delete/.test(name))).toBe(false)
  })

  it('обзор сайта: кто подключён и рубрики', async () => {
    const { data } = await tool(access, 'site_overview')
    expect(data.you).toMatchObject({ email: editor.email, role: 'editor' })
    expect(data.rubrics).toEqual(
      expect.arrayContaining([expect.objectContaining({ slug: rubric.slug })]),
    )
  })

  it('создание, правка с сохранением блоков, публикация, корзина', async () => {
    const created = await tool(access, 'create_article', {
      title: `Материал из чата ${uid}`,
      lead: 'Лид материала.',
      type: 'interview',
      rubric: rubric.slug,
      hero_image: mediaId,
      content: [
        { type: 'text', markdown: 'Первый абзац с **жирным** словом.\n\nВторой абзац.' },
        { type: 'qa', question: 'Как вы начинали?', answer_markdown: 'С *маленькой* студии.' },
        { type: 'quote', text: 'Красота - это дисциплина.', author: 'Героиня' },
        { type: 'image', media_id: mediaId, caption: 'Подпись к фото' },
        { type: 'divider' },
      ],
    })
    expect(created.isError, created.text).toBe(false)
    const article = created.data.article as Record<string, unknown> & {
      id: number
      content: Record<string, string>[]
    }
    cleanup.push({ collection: 'articles', id: article.id })
    expect(article.status).toBe('draft')
    expect(article.content.map((b) => b.type)).toEqual(['text', 'qa', 'quote', 'image', 'divider'])
    expect(article.content[0].markdown).toContain('Первый абзац с **жирным** словом.')
    expect(article.content[0].markdown).toContain('Второй абзац.')
    expect(article.content[2].text).toBe('Красота - это дисциплина.')

    // на сайте черновика нет
    const live = await payload.find({
      collection: 'articles',
      where: { id: { equals: article.id }, _status: { equals: 'published' } },
    })
    expect(live.totalDocs).toBe(0)

    // правка: первый и третий блоки - без изменений, в середине - новый текст
    const before = await payload.findByID({ collection: 'articles', id: article.id, draft: true })
    const [first, , third] = before.content ?? []
    const updated = await tool(access, 'update_article', {
      id: article.id,
      content: [
        { type: 'keep', id: article.content[0].id },
        { type: 'text', markdown: 'Новый абзац.' },
        { type: 'keep', id: article.content[2].id },
      ],
    })
    expect(updated.isError, updated.text).toBe(false)
    const after = await payload.findByID({ collection: 'articles', id: article.id, draft: true })
    expect(after.content).toHaveLength(3)
    expect(after.content?.[0]).toEqual(first)
    expect(after.content?.[2]).toEqual(third)

    const missing = await tool(access, 'update_article', {
      id: article.id,
      content: [{ type: 'keep', id: 'nope' }],
    })
    expect(missing.isError).toBe(true)
    expect(missing.text).toContain('нет в документе')

    // публикация
    const published = await tool(access, 'publish', { collection: 'articles', id: article.id })
    expect(published.isError, published.text).toBe(false)
    expect(published.data.url).toBe(`${siteOrigin()}/${rubric.slug}/${article.slug}`)
    const stored = await payload.findByID({ collection: 'articles', id: article.id, draft: false })
    expect(stored._status).toBe('published')
    expect(stored.content).toHaveLength(3)

    // правка опубликованного: на сайте остаётся прежний заголовок
    await tool(access, 'update_article', { id: article.id, title: `Новый заголовок ${uid}` })
    const site = await payload.findByID({ collection: 'articles', id: article.id, draft: false })
    expect(site.title).toBe(`Материал из чата ${uid}`)
    const opened = await tool(access, 'get_article', { id: article.id })
    expect(opened.data.status).toBe('published_with_unpublished_changes')
    expect(opened.data.title).toBe(`Новый заголовок ${uid}`)

    // снять с публикации
    const unpublished = await tool(access, 'unpublish', { collection: 'articles', id: article.id })
    expect(unpublished.isError, unpublished.text).toBe(false)
    expect(
      (await payload.findByID({ collection: 'articles', id: article.id, draft: false }))._status,
    ).toBe('draft')

    // корзина: пропадает из списков, возвращается черновиком
    const trashed = await tool(access, 'move_to_trash', { collection: 'articles', id: article.id })
    expect(trashed.isError, trashed.text).toBe(false)
    expect(
      (await payload.find({ collection: 'articles', where: { id: { equals: article.id } } }))
        .totalDocs,
    ).toBe(0)
    const inTrash = await tool(access, 'list_articles', { in_trash: true, query: uid })
    expect((inTrash.data.items as { id: number }[]).map((i) => i.id)).toContain(article.id)

    const restored = await tool(access, 'restore_from_trash', {
      collection: 'articles',
      id: article.id,
    })
    expect(restored.isError, restored.text).toBe(false)
    const back = await payload.findByID({ collection: 'articles', id: article.id, draft: true })
    expect(back.deletedAt).toBeFalsy()
    expect(back._status).toBe('draft')
  })

  it('реклама без маркировки не публикуется и через чат', async () => {
    const created = await tool(access, 'create_article', {
      title: `Реклама из чата ${uid}`,
      type: 'partner',
      rubric: rubric.id,
      hero_image: mediaId,
    })
    const id = (created.data.article as { id: number }).id
    cleanup.push({ collection: 'articles', id })

    const result = await tool(access, 'publish', { collection: 'articles', id })
    expect(result.isError).toBe(true)
    expect(result.text).toContain('advertising.erid')
    expect((await payload.findByID({ collection: 'articles', id, draft: false }))._status).toBe(
      'draft',
    )

    await tool(access, 'update_article', {
      id,
      advertising: {
        advertiser_name: 'ООО «Тест»',
        advertiser_inn: '7700000000',
        erid: 'TEST-ERID',
      },
    })
    const ok = await tool(access, 'publish', { collection: 'articles', id })
    expect(ok.isError, ok.text).toBe(false)
  })

  it('медиатека, персоны и ссылка на предпросмотр', async () => {
    const media = await tool(access, 'list_items', {
      collection: 'media',
      query: `коннектора ${uid}`,
    })
    expect((media.data.items as { id: number }[]).map((i) => i.id)).toContain(mediaId)

    const person = await tool(access, 'save_person', {
      name: `Анна Тестова ${uid}`,
      slug: `anna-${uid}`,
    })
    expect(person.isError, person.text).toBe(false)
    cleanup.push({ collection: 'people', id: (person.data.person as { id: number }).id })

    const created = await tool(access, 'create_article', {
      title: `С героиней ${uid}`,
      rubric: rubric.slug,
      people: [`anna-${uid}`],
    })
    expect(created.isError, created.text).toBe(false)
    const article = created.data.article as { id: number; slug: string; people: { slug: string }[] }
    cleanup.push({ collection: 'articles', id: article.id })
    expect(article.people[0].slug).toBe(`anna-${uid}`)

    const preview = await tool(access, 'get_preview_link', {
      collection: 'articles',
      id: article.id,
    })
    expect(preview.data.preview).toBe(
      `${siteOrigin()}/preview?path=${encodeURIComponent(`/${rubric.slug}/${article.slug}`)}`,
    )
  })
})
