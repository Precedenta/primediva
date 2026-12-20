// Коннектор для чатов на настоящей PostgreSQL: вход по OAuth целиком
// (регистрация -> согласие -> ключи -> обновление -> отзыв) и инструменты
// от имени сотрудника. Запускается в CI.
import { createHash } from 'node:crypto'
import { createServer, type Server } from 'node:http'
import type { AddressInfo } from 'node:net'

import config from '@payload-config'
import { getPayload, type Payload } from 'payload'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { GET as authServerMetadata } from '@/app/(connector)/.well-known/oauth-authorization-server/[[...issuer]]/route'
import { GET as resourceMetadata } from '@/app/(connector)/.well-known/oauth-protected-resource/[[...resource]]/route'
import { POST as mcpPost } from '@/app/(connector)/mcp/route'
import { POST as registerPost } from '@/app/(connector)/oauth/register/route'
import { POST as tokenPost } from '@/app/(connector)/oauth/token/route'
import { mcpResource, siteOrigin } from '@/connector/config'
import { _internal_photoFetch } from '@/connector/photos'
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
        'cancel_scheduled',
        'check_draft',
        'create_article',
        'get_article',
        'get_issue',
        'get_layout',
        'get_page',
        'get_preview_link',
        'import_photo_from_url',
        'layout_guide',
        'list_articles',
        'list_items',
        'list_scheduled',
        'list_versions',
        'move_to_trash',
        'publish',
        'restore_from_trash',
        'restore_version',
        'save_brand',
        'save_issue',
        'save_page',
        'save_person',
        'save_rubric',
        'schedule_publish',
        'set_layout',
        'set_photo_focus',
        'site_overview',
        'unpublish',
        'update_article',
        'update_media_info',
        'upload_photo',
      ].sort(),
    )
    // ChatGPT передаёт прикреплённый файл только полю, отмеченному в openai/fileParams
    const upload = (
      list.body.result.tools as {
        name: string
        _meta?: Record<string, unknown>
        inputSchema: { properties: Record<string, { required?: string[] }> }
      }[]
    ).find((t) => t.name === 'upload_photo')
    expect(upload?._meta?.['openai/fileParams']).toEqual(['file'])
    expect(upload?.inputSchema.properties.file.required?.sort()).toEqual([
      'download_url',
      'file_id',
    ])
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

describe('фото из чата', () => {
  // Тестовый «сайт с фото» на localhost: в работе сайта такие адреса
  // запрещены, для теста - разрешены.
  let files: Server
  let base = ''
  let jpeg: Buffer

  beforeAll(async () => {
    _internal_photoFetch.allowPrivate = true
    jpeg = await placeholderJpeg({ width: 1600, height: 1000, from: '#d9c7b8', to: '#3a2a22' })
    const big = Buffer.alloc(11 * 1024 * 1024, 1)
    files = createServer((req, res) => {
      if (req.url === '/photo.jpg')
        return res.writeHead(200, { 'Content-Type': 'image/jpeg' }).end(jpeg)
      if (req.url === '/moved') return res.writeHead(302, { Location: '/photo.jpg' }).end()
      if (req.url === '/big.jpg') return res.writeHead(200).end(big)
      if (req.url === '/page.html')
        return res.writeHead(200, { 'Content-Type': 'image/jpeg' }).end('<html>не фото</html>')
      res.writeHead(404).end()
    })
    await new Promise<void>((resolve) => files.listen(0, '127.0.0.1', resolve))
    base = `http://127.0.0.1:${(files.address() as AddressInfo).port}`
  })

  afterAll(async () => {
    _internal_photoFetch.allowPrivate = false
    await new Promise((resolve) => files.close(resolve))
  })

  type Photo = { id: number; alt: string; source: string | null; width: number; url: string }

  it('по ссылке: фото в медиатеке с источником, через переадресацию', async () => {
    const result = await tool(access, 'import_photo_from_url', {
      url: `${base}/moved`,
      alt: `Показ ${uid}`,
      photographer: 'Пресс-служба',
    })
    expect(result.isError, result.text).toBe(false)
    const photo = result.data.media as Photo
    cleanup.push({ collection: 'media', id: photo.id })
    expect(photo.alt).toBe(`Показ ${uid}`)
    expect(photo.source).toBe(`${base}/moved`)
    expect(photo.width).toBe(1600)
    expect(result.data.warnings).toEqual([])

    const saved = await payload.findByID({ collection: 'media', id: photo.id })
    expect(saved.photographer).toBe('Пресс-служба')
    expect(saved.mimeType).toBe('image/jpeg')

    const focus = await tool(access, 'set_photo_focus', { id: photo.id, x: 30, y: 20 })
    expect(focus.isError, focus.text).toBe(false)
    const refocused = await payload.findByID({ collection: 'media', id: photo.id })
    expect([refocused.focalX, refocused.focalY]).toEqual([30, 20])
  })

  it('прикреплённое в ChatGPT: файл по временной ссылке', async () => {
    const result = await tool(access, 'upload_photo', {
      file: {
        download_url: `${base}/photo.jpg`,
        file_id: 'file_test',
        file_name: 'Анна в студии.jpg',
      },
      alt: `Студия ${uid}`,
      source: 'съёмка редакции',
    })
    expect(result.isError, result.text).toBe(false)
    const photo = result.data.media as Photo
    cleanup.push({ collection: 'media', id: photo.id })
    expect(photo.source).toBe('съёмка редакции')
    const saved = await payload.findByID({ collection: 'media', id: photo.id })
    expect(saved.filename).toMatch(/^anna-v-studii.*\.jpg$/)
  })

  it('не фото, слишком большое, внутренние адреса - отказ без записи', async () => {
    const before = await payload.count({ collection: 'media' })

    const html = await tool(access, 'import_photo_from_url', { url: `${base}/page.html`, alt: 'x' })
    expect(html.isError).toBe(true)
    expect(html.text).toContain('Это не фото')

    const big = await tool(access, 'import_photo_from_url', { url: `${base}/big.jpg`, alt: 'x' })
    expect(big.isError).toBe(true)
    expect(big.text).toContain('больше 10 МБ')

    _internal_photoFetch.allowPrivate = false
    try {
      const local = await tool(access, 'import_photo_from_url', {
        url: `${base}/photo.jpg`,
        alt: 'x',
      })
      expect(local.isError).toBe(true)
      expect(local.text).toContain('https://')
      const internal = await tool(access, 'import_photo_from_url', {
        url: 'https://127.0.0.1/photo.jpg',
        alt: 'x',
      })
      expect(internal.isError).toBe(true)
      expect(internal.text).toContain('не в интернет')
    } finally {
      _internal_photoFetch.allowPrivate = true
    }

    expect((await payload.count({ collection: 'media' })).totalDocs).toBe(before.totalDocs)
  })
})

describe('проверка черновика', () => {
  let site: Server
  let base = ''

  beforeAll(async () => {
    _internal_photoFetch.allowPrivate = true
    site = createServer((req, res) => {
      if (req.url === '/ok') return res.writeHead(200).end('ok')
      if (req.url === '/moved') return res.writeHead(301, { Location: '/ok' }).end()
      res.writeHead(404).end()
    })
    await new Promise<void>((resolve) => site.listen(0, '127.0.0.1', resolve))
    base = `http://127.0.0.1:${(site.address() as AddressInfo).port}`
  })

  afterAll(async () => {
    _internal_photoFetch.allowPrivate = false
    await new Promise((resolve) => site.close(resolve))
  })

  type Problem = { where: string; message: string }

  it('реклама без маркировки, битая ссылка, пустой блок, нет главного фото', async () => {
    const created = await tool(access, 'create_article', {
      title: `На проверку ${uid}`,
      type: 'partner',
      rubric: rubric.id,
      content: [
        {
          type: 'text',
          markdown: `Рабочая [ссылка](${base}/moved) и [битая](${base}/missing).`,
        },
        { type: 'quote', text: ' ' },
      ],
    })
    expect(created.isError, created.text).toBe(false)
    const id = (created.data.article as { id: number }).id
    cleanup.push({ collection: 'articles', id })

    const check = await tool(access, 'check_draft', { collection: 'articles', id })
    expect(check.isError, check.text).toBe(false)
    const errors = check.data.errors as Problem[]
    const warnings = check.data.warnings as Problem[]
    expect(check.data.ready_to_publish).toBe(false)
    expect(errors.map((e) => e.where)).toEqual(
      expect.arrayContaining(['advertising.advertiserName', 'advertising.erid']),
    )
    const text = warnings.map((w) => w.message).join('\n')
    expect(text).toContain('Нет главного фото')
    expect(text).toContain('Нет лида')
    expect(text).toContain(`${base}/missing: страница не найдена`)
    expect(text).not.toContain(`${base}/moved:`)
    expect(check.data.links_checked).toBe(2)
    expect(check.data.share_link).toContain('/preview/share?t=')
  })

  it('ссылка на 24 часа подписана и не подделывается', async () => {
    const { createShareToken, readShareToken } = await import('@/connector/share')
    const { token } = createShareToken({ collection: 'articles', id: 7, user: editor.id })
    expect(readShareToken(token)).toMatchObject({ collection: 'articles', id: 7, user: editor.id })
    expect(readShareToken(`${token}x`)).toBeNull()
  })
})

describe('версии и отложенная публикация', () => {
  it('история версий: прежняя версия возвращается черновиком', async () => {
    const created = await tool(access, 'create_article', {
      title: `Версия один ${uid}`,
      rubric: rubric.id,
      hero_image: mediaId,
    })
    const id = (created.data.article as { id: number }).id
    cleanup.push({ collection: 'articles', id })
    const published = await tool(access, 'publish', { collection: 'articles', id })
    expect(published.isError, published.text).toBe(false)
    const updated = await tool(access, 'update_article', { id, title: `Версия два ${uid}` })
    expect(updated.isError, updated.text).toBe(false)
    expect((await tool(access, 'publish', { collection: 'articles', id })).isError).toBe(false)

    const list = await tool(access, 'list_versions', { collection: 'articles', id })
    expect(list.isError, list.text).toBe(false)
    const versions = list.data.versions as { version_id: string; title: string; status: string }[]
    expect(versions[0]).toMatchObject({ title: `Версия два ${uid}`, status: 'опубликована' })
    const first = versions.find((v) => v.title === `Версия один ${uid}`)
    expect(first).toBeTruthy()

    const restored = await tool(access, 'restore_version', {
      collection: 'articles',
      version_id: first!.version_id,
    })
    expect(restored.isError, restored.text).toBe(false)
    const latest = await payload.findByID({ collection: 'articles', id, draft: true })
    expect(latest.title).toBe(`Версия один ${uid}`)
    expect(latest._status).toBe('draft')
    // на сайте - по-прежнему опубликованная вторая версия
    const live = await payload.findByID({ collection: 'articles', id, draft: false })
    expect(live.title).toBe(`Версия два ${uid}`)
    expect(live._status).toBe('published')
  })

  it('расписание: запланировать, увидеть, отменить; реклама без маркировки - нельзя', async () => {
    const created = await tool(access, 'create_article', {
      title: `По расписанию ${uid}`,
      rubric: rubric.id,
    })
    const id = (created.data.article as { id: number }).id
    cleanup.push({ collection: 'articles', id })
    const at = new Date(Date.now() + 3 * 60 * 60 * 1000).toISOString()

    const scheduled = await tool(access, 'schedule_publish', { collection: 'articles', id, at })
    expect(scheduled.isError, scheduled.text).toBe(false)
    const jobId = scheduled.data.job_id
    const duplicate = await tool(access, 'schedule_publish', { collection: 'articles', id, at })
    expect(duplicate.isError).toBe(true)

    const list = await tool(access, 'list_scheduled', { collection: 'articles', id })
    expect(list.isError, list.text).toBe(false)
    expect((list.data.scheduled as { job_id: unknown; action: string }[])[0]).toMatchObject({
      job_id: jobId,
      action: 'publish',
    })

    const cancelled = await tool(access, 'cancel_scheduled', { job_id: jobId })
    expect(cancelled.isError, cancelled.text).toBe(false)
    const after = await tool(access, 'list_scheduled', { collection: 'articles', id })
    expect(after.data.scheduled).toEqual([])

    const past = await tool(access, 'schedule_publish', {
      collection: 'articles',
      id,
      at: '2020-01-01T10:00',
    })
    expect(past.isError).toBe(true)
    expect(past.text).toContain('прошло')

    const ad = await tool(access, 'create_article', {
      title: `Реклама по расписанию ${uid}`,
      type: 'partner',
      rubric: rubric.id,
    })
    const adId = (ad.data.article as { id: number }).id
    cleanup.push({ collection: 'articles', id: adId })
    const refused = await tool(access, 'schedule_publish', { collection: 'articles', id: adId, at })
    expect(refused.isError).toBe(true)
    expect(refused.text).toContain('erid')
  })
})

describe('своя вёрстка из чата', () => {
  it('справочник, ошибки не сохраняются, верная вёрстка - черновиком', async () => {
    const guide = await tool(access, 'layout_guide')
    expect(guide.isError, guide.text).toBe(false)
    expect(guide.text).toContain('pd-block')

    const created = await tool(access, 'create_article', {
      title: `Вёрстка ${uid}`,
      rubric: rubric.id,
      hero_image: mediaId,
      content: [
        { type: 'text', markdown: 'Первый абзац редакции.' },
        { type: 'quote', text: 'Цитата героини' },
      ],
    })
    expect(created.isError, created.text).toBe(false)
    const id = (created.data.article as { id: number }).id
    cleanup.push({ collection: 'articles', id })

    const opened = await tool(access, 'get_layout', { id })
    expect(opened.isError, opened.text).toBe(false)
    expect(opened.data.mode).toBe('standard')
    expect(opened.data.blocks).toMatchObject([
      { n: 1, type: 'text', starts_with: 'Первый абзац редакции.' },
      { n: 2, type: 'quote', starts_with: 'Цитата героини' },
    ])

    const bad = await tool(access, 'set_layout', {
      id,
      html: '<section onclick="x()"><script>alert(1)</script><pd-block n="5"></pd-block><pd-media id="999999"></pd-media></section>',
      css: '@import url(https://evil.example/x.css); .a { color: red }',
    })
    expect(bad.isError).toBe(true)
    expect(bad.text).toContain('Не сохранено')
    expect(bad.text).toContain('pd-block n="5"')
    expect(bad.text).toContain('pd-media id="999999"')
    const untouched = await payload.findByID({ collection: 'articles', id, draft: true })
    expect(untouched.layoutMode ?? 'standard').toBe('standard')
    expect(untouched.customLayout?.html ?? '').toBe('')

    const good = await tool(access, 'set_layout', {
      id,
      html: `<section class="cover" data-reveal><pd-title></pd-title><pd-media id="${mediaId}" size="large"></pd-media><pd-block n="1"></pd-block></section>`,
      css: '.cover { display: grid; gap: 2rem } body { background: #2a0a14 }',
    })
    expect(good.isError, good.text).toBe(false)
    expect(good.data.placed_blocks).toEqual([1])
    expect((good.data.warnings as string[]).join('\n')).toContain('Блоки 2')
    expect(good.data.share_link).toContain('/preview/share?t=')

    const saved = await payload.findByID({ collection: 'articles', id, draft: true })
    expect(saved.layoutMode).toBe('custom')
    expect(saved._status).toBe('draft')
    expect(saved.customLayout?.html).toContain('<pd-block n="1">')

    const check = await tool(access, 'check_draft', { collection: 'articles', id })
    expect(check.isError, check.text).toBe(false)
    const warnings = check.data.warnings as { where: string; message: string }[]
    expect(warnings.some((w) => w.where === 'своя вёрстка' && w.message.includes('Блоки 2'))).toBe(
      true,
    )

    const standard = await tool(access, 'set_layout', { id, mode: 'standard' })
    expect(standard.isError, standard.text).toBe(false)
    const back = await payload.findByID({ collection: 'articles', id, draft: true })
    expect(back.layoutMode).toBe('standard')
    expect(back.customLayout?.html).toContain('<pd-block n="1">')
  })
})
