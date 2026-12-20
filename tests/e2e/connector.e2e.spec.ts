// Коннектор для чатов в браузере: вход сотрудника, страница согласия,
// возврат в чат с кодом, ключи, черновик из чата и его предпросмотр.
import { createHash, randomBytes } from 'node:crypto'

import { type APIRequestContext, expect, test } from '@playwright/test'

import { SEED_SLUGS as S } from '../../src/seed/fixtures'

const REDIRECT = 'https://claude.ai/api/mcp/auth_callback'
const USER = { email: 'e2e-editor@test.local', password: 'e2e-Password-123456' }

// Сотрудник для проверки: в пустой базе CI - первый пользователь.
async function ensureUser(api: APIRequestContext) {
  const login = await api.post('/api/users/login', { data: USER })
  if (login.ok()) return true
  const created = await api.post('/api/users/first-register', {
    data: { ...USER, name: 'Редактор E2E' },
  })
  return created.ok()
}

async function mcp(
  api: APIRequestContext,
  token: string,
  name: string,
  args: Record<string, unknown>,
) {
  const response = await api.post('/mcp', {
    headers: {
      Authorization: `Bearer ${token}`,
      Accept: 'application/json, text/event-stream',
      'MCP-Protocol-Version': '2025-06-18',
    },
    data: { jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: args } },
  })
  expect(response.status()).toBe(200)
  const body = await response.json()
  expect(body.result.isError, body.result.content[0].text).toBeFalsy()
  return JSON.parse(body.result.content[0].text)
}

test('подключение чата: вход, согласие, ключи, черновик и предпросмотр', async ({
  browser,
  page,
  request,
}, testInfo) => {
  const api = page.request
  test.skip(!(await ensureUser(api)), 'нет тестового сотрудника (база не пустая)')
  await page.context().clearCookies()

  // чат регистрируется сам
  const registered = await request.post('/oauth/register', {
    data: { client_name: 'Claude', redirect_uris: [REDIRECT] },
  })
  expect(registered.status()).toBe(201)
  const { client_id: clientId } = await registered.json()

  const verifier = randomBytes(48).toString('base64url')
  const challenge = createHash('sha256').update(verifier).digest('base64url')
  const authorize = `/oauth/authorize?${new URLSearchParams({
    response_type: 'code',
    client_id: clientId,
    redirect_uri: REDIRECT,
    code_challenge: challenge,
    code_challenge_method: 'S256',
    state: 'e2e-state',
    scope: 'content',
  })}`

  // не вошёл - ведёт на вход в админку и обратно
  await page.goto(authorize)
  await expect(page).toHaveURL(/\/admin\/login\?redirect=/)
  await page.locator('#field-email').fill(USER.email)
  await page.locator('#field-password').fill(USER.password)
  await page.locator('form button[type="submit"]').click()
  await page.waitForURL(/\/oauth\/authorize/)

  await expect(page.getByRole('heading', { name: /Claude.*просит доступ/ })).toBeVisible()
  await expect(page.getByText('удалять навсегда')).toBeVisible()
  await page.waitForTimeout(600)
  await page.screenshot({
    path: `screenshots/${testInfo.project.name}/15-connector-consent.png`,
    fullPage: true,
  })

  // «Разрешить» - сайт отвечает переадресацией в чат с кодом. На настоящий
  // claude.ai не ходим: ответ сайта перехватывается, а в браузер отдаётся
  // заглушка (перехват переадресаций Playwright не ловит, поэтому так).
  await page.route(/^https:\/\/(claude\.ai|claude\.com)\//, (route) => route.abort())
  let location = ''
  await page.route('**/oauth/decide', async (route) => {
    const response = await route.fetch({ maxRedirects: 0 })
    expect(response.status()).toBe(303)
    location = response.headers()['location'] ?? ''
    await route.fulfill({
      status: 200,
      contentType: 'text/html; charset=utf-8',
      body: '<p>возврат в чат</p>',
    })
  })
  await page.getByRole('button', { name: 'Разрешить' }).click()
  await expect(page.getByText('возврат в чат')).toBeVisible()
  const back = new URL(location)
  expect(`${back.origin}${back.pathname}`).toBe(REDIRECT)
  expect(back.searchParams.get('state')).toBe('e2e-state')
  const code = back.searchParams.get('code') as string
  expect(code).toMatch(/^pd_code_/)

  const tokenResponse = await request.post('/oauth/token', {
    form: {
      grant_type: 'authorization_code',
      code,
      code_verifier: verifier,
      client_id: clientId,
      redirect_uri: REDIRECT,
    },
  })
  expect(tokenResponse.status()).toBe(200)
  const { access_token: token } = await tokenResponse.json()

  // черновик из чата
  const media = await mcp(request, token, 'list_items', { collection: 'media', limit: 1 })
  const title = `Черновик из чата ${testInfo.project.name} ${Date.now()}`
  const { article } = await mcp(request, token, 'create_article', {
    title,
    lead: 'Проверка предпросмотра черновика.',
    rubric: S.rubrics.style,
    hero_image: media.items[0].id,
    content: [{ type: 'text', markdown: 'Текст черновика из чата.' }],
  })
  const path = `/${S.rubrics.style}/${article.slug}`

  // посетителю черновик не виден
  expect((await request.get(path)).status()).toBe(404)

  // сотруднику (вошёл в админку) - виден в предпросмотре
  const preview = await mcp(request, token, 'get_preview_link', {
    collection: 'articles',
    id: article.id,
  })
  await page.goto(preview.preview.replace(/^https?:\/\/[^/]+/, ''))
  await expect(page).toHaveURL(new RegExp(`${path}$`))
  await expect(page.getByRole('heading', { name: title })).toBeVisible()
  await expect(page.getByRole('status')).toContainText('Предпросмотр')
  await page.waitForTimeout(1800)
  await page.screenshot({ path: `screenshots/${testInfo.project.name}/16-connector-preview.png` })

  // проверка черновика: всё на месте, ссылок нет
  const check = await mcp(request, token, 'check_draft', { collection: 'articles', id: article.id })
  expect(check.errors).toEqual([])
  expect(check.share_link).toContain('/preview/share?t=')

  // ссылка на 24 часа: гость без входа видит этот черновик и только его
  const { article: other } = await mcp(request, token, 'create_article', {
    title: `${title} - другой`,
    rubric: S.rubrics.style,
    content: [{ type: 'text', markdown: 'Другой черновик.' }],
  })
  const guest = await browser.newContext({ baseURL: testInfo.project.use.baseURL })
  const guestPage = await guest.newPage()
  await guestPage.goto(preview.share_link.replace(/^https?:\/\/[^/]+/, ''))
  await expect(guestPage).toHaveURL(new RegExp(`${path}$`))
  await expect(guestPage.getByRole('heading', { name: title })).toBeVisible()
  await expect(guestPage.getByRole('status')).toContainText('ссылка действует до')
  await guestPage.waitForTimeout(1800)
  await guestPage.screenshot({
    path: `screenshots/${testInfo.project.name}/18-connector-share-preview.png`,
  })
  expect((await guestPage.goto(`/${S.rubrics.style}/${other.slug}`))?.status()).toBe(404)
  // испорченная ссылка не работает
  const forged = await guest.request.get(`/preview/share?t=${preview.share_link.split('t=')[1]}x`)
  expect(forged.status()).toBe(410)
  await guest.close()

  await mcp(request, token, 'move_to_trash', { collection: 'articles', id: other.id })
  await mcp(request, token, 'move_to_trash', { collection: 'articles', id: article.id })
})

test('страница согласия: неизвестный чат и подделка запроса', async ({
  page,
  request,
}, testInfo) => {
  await page.goto('/oauth/authorize?client_id=unknown')
  await expect(page.getByText('Подключение не удалось')).toBeVisible()
  await page.screenshot({ path: `screenshots/${testInfo.project.name}/17-connector-error.png` })

  const forged = await request.post('/oauth/decide', {
    headers: { Origin: 'https://evil.example' },
    form: { decision: 'allow', client_id: 'x' },
  })
  expect(forged.status()).toBe(403)
})

test('описание коннектора и 401 без ключа', async ({ request }) => {
  const metadata = await (await request.get('/.well-known/oauth-protected-resource/mcp')).json()
  expect(metadata.resource).toMatch(/\/mcp$/)
  const unauthorized = await request.post('/mcp', {
    data: { jsonrpc: '2.0', id: 1, method: 'tools/list' },
  })
  expect(unauthorized.status()).toBe(401)
  expect(unauthorized.headers()['www-authenticate']).toContain('resource_metadata=')
})
