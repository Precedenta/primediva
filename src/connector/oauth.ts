// Вход чатов на сайт по стандарту OAuth 2.1 (так подключаются коннекторы
// Claude и ChatGPT): регистрация чата, код входа после согласия сотрудника,
// выдача и обновление ключей доступа. В базе хранятся только хеши.
import type { Payload } from 'payload'

import type { ConnectorClient, ConnectorSession, User } from '@/payload-types'

import { grantedScope, isAllowedRedirectUri, mcpResource, SCOPE, siteOrigin, TTL } from './config'
import { randomToken, sha256, verifyPkce, verifySecret } from './crypto'

const SESSIONS = 'connector-sessions' as const
const CLIENTS = 'connector-clients' as const

const inSeconds = (seconds: number) => new Date(Date.now() + seconds * 1000).toISOString()
const isPast = (iso: string | null | undefined) => !iso || new Date(iso).getTime() <= Date.now()
const relationId = (value: number | { id: number } | null | undefined) =>
  value && typeof value === 'object' ? value.id : (value ?? null)

export type OAuthFailure = { error: string; description: string; status?: number }
type Result<T> = ({ ok: true } & T) | ({ ok: false } & OAuthFailure)

const fail = (error: string, description: string, status = 400): { ok: false } & OAuthFailure => ({
  ok: false,
  error,
  description,
  status,
})

// --- Регистрация чата (RFC 7591) -------------------------------------------

const AUTH_METHODS = ['none', 'client_secret_post', 'client_secret_basic'] as const
type AuthMethod = (typeof AUTH_METHODS)[number]
const GRANT_TYPES = ['authorization_code', 'refresh_token']

export type RegisteredClient = {
  client_id: string
  client_id_issued_at: number
  client_name?: string
  redirect_uris: string[]
  grant_types: string[]
  response_types: string[]
  token_endpoint_auth_method: AuthMethod
  client_secret?: string
  client_secret_expires_at?: number
}

const MAX_UNUSED_CLIENTS = 200

export async function registerClient(
  payload: Payload,
  body: unknown,
): Promise<Result<{ client: RegisteredClient }>> {
  if (!body || typeof body !== 'object')
    return fail('invalid_client_metadata', 'Ожидается JSON с данными программы.')
  const input = body as Record<string, unknown>

  const redirectUris = input.redirect_uris
  if (
    !Array.isArray(redirectUris) ||
    redirectUris.length === 0 ||
    redirectUris.length > 10 ||
    !redirectUris.every(
      (uri) => typeof uri === 'string' && uri.length <= 2000 && isAllowedRedirectUri(uri),
    )
  ) {
    return fail(
      'invalid_redirect_uri',
      'Нужен список адресов возврата (не больше 10): Claude, ChatGPT или localhost.',
    )
  }

  const method = (input.token_endpoint_auth_method ?? 'none') as AuthMethod
  if (!AUTH_METHODS.includes(method)) {
    return fail(
      'invalid_client_metadata',
      'Поддерживаются способы входа программы: none, client_secret_post, client_secret_basic.',
    )
  }

  const grantTypes = Array.isArray(input.grant_types)
    ? input.grant_types
    : ['authorization_code', 'refresh_token']
  if (
    !grantTypes.every((grant) => GRANT_TYPES.includes(grant as string)) ||
    !grantTypes.includes('authorization_code')
  ) {
    return fail(
      'invalid_client_metadata',
      'Поддерживаются grant_types: authorization_code, refresh_token.',
    )
  }
  const responseTypes = Array.isArray(input.response_types) ? input.response_types : ['code']
  if (responseTypes.length !== 1 || responseTypes[0] !== 'code') {
    return fail('invalid_client_metadata', 'Поддерживается только response_types: code.')
  }

  const name =
    typeof input.client_name === 'string' && input.client_name.trim()
      ? input.client_name.trim().slice(0, 120)
      : undefined

  // Зарегистрированные, но так и не подключённые программы - удалить.
  await payload.delete({
    collection: CLIENTS,
    where: {
      and: [
        { lastUsedAt: { exists: false } },
        { createdAt: { less_than: inSeconds(-TTL.unusedClient) } },
      ],
    },
  })
  const { totalDocs: unused } = await payload.count({
    collection: CLIENTS,
    where: { lastUsedAt: { exists: false } },
  })
  if (unused >= MAX_UNUSED_CLIENTS) {
    return fail('temporarily_unavailable', 'Слишком много регистраций. Попробуйте позже.', 429)
  }

  const clientId = `pd_client_${randomToken(16)}`
  const clientSecret = method === 'none' ? undefined : `pd_secret_${randomToken()}`
  const doc = await payload.create({
    collection: CLIENTS,
    data: {
      clientId,
      name,
      redirectUris: redirectUris as string[],
      secretHash: clientSecret ? sha256(clientSecret) : undefined,
    },
  })

  return {
    ok: true,
    client: {
      client_id: clientId,
      client_id_issued_at: Math.floor(new Date(doc.createdAt).getTime() / 1000),
      ...(name ? { client_name: name } : {}),
      redirect_uris: redirectUris as string[],
      grant_types: grantTypes as string[],
      response_types: ['code'],
      token_endpoint_auth_method: method,
      ...(clientSecret ? { client_secret: clientSecret, client_secret_expires_at: 0 } : {}),
    },
  }
}

export async function findClient(payload: Payload, clientId: string | null | undefined) {
  if (!clientId || clientId.length > 200) return null
  const { docs } = await payload.find({
    collection: CLIENTS,
    where: { clientId: { equals: clientId } },
    limit: 1,
    depth: 0,
  })
  return docs[0] ?? null
}

const redirectUrisOf = (client: ConnectorClient): string[] =>
  Array.isArray(client.redirectUris)
    ? (client.redirectUris as unknown[]).filter((u): u is string => typeof u === 'string')
    : []

// Название чата для страницы согласия и списка подключений.
export function clientLabel(client: ConnectorClient): string {
  return client.name || new URL(redirectUrisOf(client)[0] ?? siteOrigin()).hostname
}

// --- Запрос входа (/oauth/authorize) ---------------------------------------

export type AuthorizeParams = {
  client: ConnectorClient
  redirectUri: string
  state: string | null
  codeChallenge: string
  resource: string
  scope: string
}

// Ошибки, о которых нельзя сообщить чату переадресацией (неизвестный чат
// или чужой адрес возврата): показываем их сотруднику на странице.
export type AuthorizeCheck =
  ({ ok: true } & AuthorizeParams) | { ok: false; fatal: string } | { ok: false; redirect: string }

// Адрес ресурса, который чат просит (RFC 8707). Принимаем адрес коннектора
// и адрес сайта; сохраняем всегда адрес коннектора.
function acceptResource(value: string | null): boolean {
  if (!value) return true
  const normalized = value.replace(/\/+$/, '')
  return normalized === mcpResource() || normalized === siteOrigin()
}

export function withParams(
  base: string,
  params: Record<string, string | null | undefined>,
): string {
  const url = new URL(base)
  for (const [key, value] of Object.entries(params))
    if (value != null) url.searchParams.set(key, value)
  return url.toString()
}

export async function checkAuthorizeRequest(
  payload: Payload,
  params: URLSearchParams | Record<string, string | undefined>,
): Promise<AuthorizeCheck> {
  const get = (key: string) =>
    (params instanceof URLSearchParams ? params.get(key) : params[key]) ?? null

  const client = await findClient(payload, get('client_id'))
  if (!client)
    return {
      ok: false,
      fatal:
        'Программа не зарегистрирована на сайте. Подключите коннектор заново из настроек чата.',
    }

  const registered = redirectUrisOf(client)
  const requested = get('redirect_uri')
  const redirectUri = requested ?? (registered.length === 1 ? registered[0] : null)
  if (!redirectUri || !registered.includes(redirectUri)) {
    return {
      ok: false,
      fatal: 'Адрес возврата не совпадает с зарегистрированным. Подключите коннектор заново.',
    }
  }

  const state = get('state')
  const back = (error: string, description: string) => ({
    ok: false as const,
    redirect: withParams(redirectUri, {
      error,
      error_description: description,
      state,
      iss: siteOrigin(),
    }),
  })

  if (get('response_type') !== 'code')
    return back('unsupported_response_type', 'Only response_type=code is supported')
  const codeChallenge = get('code_challenge')
  if (!codeChallenge || !/^[A-Za-z0-9_-]{43}$/.test(codeChallenge)) {
    return back('invalid_request', 'PKCE code_challenge (S256) is required')
  }
  if (get('code_challenge_method') !== 'S256')
    return back('invalid_request', 'code_challenge_method must be S256')
  if (!acceptResource(get('resource')))
    return back('invalid_target', `Unknown resource, use ${mcpResource()}`)

  return {
    ok: true,
    client,
    redirectUri,
    state,
    codeChallenge,
    resource: mcpResource(),
    scope: grantedScope(get('scope')),
  }
}

// Сотрудник разрешил доступ: выдаём одноразовый код и возвращаем в чат.
export async function approveAuthorization(
  payload: Payload,
  params: AuthorizeParams,
  user: Pick<User, 'id'>,
) {
  const code = `pd_code_${randomToken()}`
  await payload.create({
    collection: SESSIONS,
    data: {
      user: user.id,
      client: params.client.id,
      clientName: clientLabel(params.client),
      codeHash: sha256(code),
      codeExpiresAt: inSeconds(TTL.code),
      codeChallenge: params.codeChallenge,
      redirectUri: params.redirectUri,
      resource: params.resource,
      scope: params.scope,
    },
  })
  await payload.update({
    collection: CLIENTS,
    id: params.client.id,
    data: { lastUsedAt: new Date().toISOString() },
  })
  return withParams(params.redirectUri, { code, state: params.state, iss: siteOrigin() })
}

export function denyAuthorization(params: AuthorizeParams) {
  return withParams(params.redirectUri, {
    error: 'access_denied',
    error_description: 'The user denied access',
    state: params.state,
    iss: siteOrigin(),
  })
}

// --- Выдача ключей (/oauth/token) ------------------------------------------

export type TokenResponse = {
  access_token: string
  token_type: 'Bearer'
  expires_in: number
  refresh_token: string
  scope: string
}

type ClientCredentials = { clientId: string | null; clientSecret: string | null }

// Программа называет себя в теле запроса или заголовком Basic.
export function readClientCredentials(
  form: URLSearchParams,
  authorization: string | null,
): ClientCredentials {
  if (authorization?.toLowerCase().startsWith('basic ')) {
    try {
      const decoded = Buffer.from(authorization.slice(6).trim(), 'base64').toString('utf8')
      const separator = decoded.indexOf(':')
      if (separator > 0) {
        return {
          clientId: decodeURIComponent(decoded.slice(0, separator)),
          clientSecret: decodeURIComponent(decoded.slice(separator + 1)),
        }
      }
    } catch {
      // неверный заголовок - проверим тело
    }
  }
  return { clientId: form.get('client_id'), clientSecret: form.get('client_secret') }
}

async function authenticateClient(payload: Payload, credentials: ClientCredentials) {
  const client = await findClient(payload, credentials.clientId)
  if (!client) return null
  if (client.secretHash) {
    if (!credentials.clientSecret || !verifySecret(credentials.clientSecret, client.secretHash))
      return null
  }
  return client
}

async function issueTokens(payload: Payload, session: ConnectorSession): Promise<TokenResponse> {
  const accessToken = `pd_at_${randomToken()}`
  const refreshToken = `pd_rt_${randomToken()}`
  await payload.update({
    collection: SESSIONS,
    id: session.id,
    data: {
      codeHash: null,
      codeExpiresAt: null,
      codeChallenge: null,
      accessHash: sha256(accessToken),
      accessExpiresAt: inSeconds(TTL.access),
      refreshHash: sha256(refreshToken),
      refreshExpiresAt: inSeconds(TTL.refresh),
      lastUsedAt: new Date().toISOString(),
    },
  })
  return {
    access_token: accessToken,
    token_type: 'Bearer',
    expires_in: TTL.access,
    refresh_token: refreshToken,
    scope: session.scope || SCOPE,
  }
}

// Просроченные коды и подключения - удалить.
async function pruneSessions(payload: Payload) {
  const now = new Date().toISOString()
  await payload.delete({
    collection: SESSIONS,
    where: {
      or: [
        { refreshExpiresAt: { less_than: now } },
        { and: [{ accessHash: { exists: false } }, { codeExpiresAt: { less_than: now } }] },
      ],
    },
  })
}

async function findSession(
  payload: Payload,
  field: 'codeHash' | 'refreshHash' | 'accessHash',
  secret: string,
) {
  if (!secret || secret.length > 200) return null
  const { docs } = await payload.find({
    collection: SESSIONS,
    where: { [field]: { equals: sha256(secret) } },
    limit: 1,
    depth: 0,
  })
  return docs[0] ?? null
}

async function userExists(payload: Payload, id: number) {
  const { totalDocs } = await payload.count({ collection: 'users', where: { id: { equals: id } } })
  return totalDocs > 0
}

export async function exchangeToken(
  payload: Payload,
  form: URLSearchParams,
  authorization: string | null,
): Promise<Result<{ tokens: TokenResponse }>> {
  const client = await authenticateClient(payload, readClientCredentials(form, authorization))
  if (!client) return fail('invalid_client', 'Программа не найдена или неверный секрет.', 401)

  const grantType = form.get('grant_type')
  await pruneSessions(payload)

  if (grantType === 'authorization_code') {
    const session = await findSession(payload, 'codeHash', form.get('code') ?? '')
    if (!session || relationId(session.client) !== client.id)
      return fail('invalid_grant', 'Код входа неверный или уже использован.')
    if (isPast(session.codeExpiresAt)) {
      await payload.delete({ collection: SESSIONS, id: session.id })
      return fail('invalid_grant', 'Код входа просрочен. Подключитесь заново.')
    }
    const redirectUri = form.get('redirect_uri')
    if (redirectUri && redirectUri !== session.redirectUri)
      return fail('invalid_grant', 'Адрес возврата не совпадает.')
    if (
      !session.codeChallenge ||
      !verifyPkce(form.get('code_verifier') ?? '', session.codeChallenge)
    ) {
      return fail('invalid_grant', 'Проверка PKCE не пройдена.')
    }
    if (!acceptResource(form.get('resource')))
      return fail('invalid_target', `Неизвестный ресурс, нужен ${mcpResource()}`)
    if (!(await userExists(payload, relationId(session.user) as number))) {
      await payload.delete({ collection: SESSIONS, id: session.id })
      return fail('invalid_grant', 'Сотрудник не найден.')
    }
    return { ok: true, tokens: await issueTokens(payload, session) }
  }

  if (grantType === 'refresh_token') {
    const session = await findSession(payload, 'refreshHash', form.get('refresh_token') ?? '')
    if (!session || relationId(session.client) !== client.id || isPast(session.refreshExpiresAt)) {
      return fail('invalid_grant', 'Ключ обновления неверный или просрочен. Подключитесь заново.')
    }
    if (!acceptResource(form.get('resource')))
      return fail('invalid_target', `Неизвестный ресурс, нужен ${mcpResource()}`)
    if (!(await userExists(payload, relationId(session.user) as number))) {
      await payload.delete({ collection: SESSIONS, id: session.id })
      return fail('invalid_grant', 'Сотрудник не найден.')
    }
    return { ok: true, tokens: await issueTokens(payload, session) }
  }

  return fail('unsupported_grant_type', 'Поддерживаются authorization_code и refresh_token.')
}

// --- Проверка ключа при обращении к коннектору -----------------------------

export type ConnectorUser = User & { collection: 'users' }

export async function authenticateAccessToken(
  payload: Payload,
  token: string,
): Promise<{ user: ConnectorUser; session: ConnectorSession } | null> {
  const session = await findSession(payload, 'accessHash', token)
  if (!session || isPast(session.accessExpiresAt) || session.resource !== mcpResource()) return null

  const userId = relationId(session.user)
  if (!userId) return null
  const user = await payload.findByID({
    collection: 'users',
    id: userId,
    depth: 0,
    disableErrors: true,
  })
  if (!user) return null

  // Отметка «последнее обращение» - не чаще раза в 5 минут.
  if (!session.lastUsedAt || Date.now() - new Date(session.lastUsedAt).getTime() > 5 * 60 * 1000) {
    await payload.update({
      collection: SESSIONS,
      id: session.id,
      data: { lastUsedAt: new Date().toISOString() },
    })
  }
  return { user: { ...user, collection: 'users' }, session }
}
