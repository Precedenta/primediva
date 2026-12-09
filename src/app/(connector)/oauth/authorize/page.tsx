// Страница согласия: сотрудник разрешает чату (Claude, ChatGPT) работать
// с сайтом от его имени. Если сотрудник не вошёл - сначала вход в админку.
import configPromise from '@payload-config'
import { headers } from 'next/headers'
import { redirect } from 'next/navigation'
import { getPayload } from 'payload'
import type { ReactNode } from 'react'

import { checkAuthorizeRequest, clientLabel } from '@/connector/oauth'

export const dynamic = 'force-dynamic'

type SearchParams = Promise<Record<string, string | string[] | undefined>>

const FORWARDED = [
  'response_type',
  'client_id',
  'redirect_uri',
  'code_challenge',
  'code_challenge_method',
  'state',
  'scope',
  'resource',
]

function Card({ children }: { children: ReactNode }) {
  return (
    <div className="w-full max-w-xl border border-line bg-paper px-6 py-10 sm:px-12 sm:py-14">
      <p className="wordmark text-center text-xl">PRIME DIVA</p>
      <div className="mx-auto mt-8 h-px w-16 bg-line" />
      {children}
    </div>
  )
}

export default async function AuthorizePage({ searchParams }: { searchParams: SearchParams }) {
  const raw = await searchParams
  const params: Record<string, string> = {}
  for (const key of FORWARDED) {
    const value = raw[key]
    if (typeof value === 'string') params[key] = value
  }

  const payload = await getPayload({ config: configPromise })
  const check = await checkAuthorizeRequest(payload, params)

  if (!check.ok && 'fatal' in check) {
    return (
      <Card>
        <p className="eyebrow mt-8 text-center text-accent">Подключение не удалось</p>
        <p className="mt-4 text-center font-serif text-2xl leading-snug">{check.fatal}</p>
      </Card>
    )
  }
  if (!check.ok) redirect(check.redirect)

  const { user } = await payload.auth({ headers: await headers() })
  if (!user) {
    const back = `/oauth/authorize?${new URLSearchParams(params).toString()}`
    redirect(`/admin/login?redirect=${encodeURIComponent(back)}`)
  }

  const name = clientLabel(check.client)
  const returnHost = new URL(check.redirectUri).host

  return (
    <Card>
      <p className="eyebrow mt-8 text-center text-muted">Подключение чата</p>
      <h1 className="display mt-4 text-center text-4xl sm:text-5xl">
        «{name}» просит доступ к сайту
      </h1>
      <p className="mt-6 text-center text-sm text-ink-soft">
        Чат будет работать от вашего имени: {user.name || user.email}
      </p>

      <div className="mt-10 grid gap-8 text-sm leading-relaxed sm:grid-cols-2">
        <div>
          <p className="eyebrow text-ink">Сможет</p>
          <ul className="mt-3 list-disc space-y-1 pl-4 text-ink-soft">
            <li>создавать и править материалы, номера, страницы, рубрики, персоны и бренды</li>
            <li>находить фото в медиатеке и ставить их в материалы</li>
            <li>публиковать и снимать с публикации</li>
            <li>убирать в корзину (вернуть можно в админке)</li>
          </ul>
        </div>
        <div>
          <p className="eyebrow text-ink">Не сможет</p>
          <ul className="mt-3 list-disc space-y-1 pl-4 text-ink-soft">
            <li>удалять навсегда</li>
            <li>менять пользователей и настройки сайта</li>
            <li>загружать фото (только в админке)</li>
            <li>публиковать рекламу без маркировки</li>
          </ul>
        </div>
      </div>

      <form
        method="post"
        action="/oauth/decide"
        className="mt-12 flex flex-col gap-3 sm:flex-row-reverse"
      >
        {Object.entries(params).map(([key, value]) => (
          <input key={key} type="hidden" name={key} value={value} />
        ))}
        <button
          type="submit"
          name="decision"
          value="allow"
          className="eyebrow flex-1 bg-ink px-6 py-4 text-paper transition-colors hover:bg-accent"
        >
          Разрешить
        </button>
        <button
          type="submit"
          name="decision"
          value="deny"
          className="eyebrow flex-1 border border-ink px-6 py-4 transition-colors hover:bg-sand"
        >
          Отказать
        </button>
      </form>

      <p className="mt-8 text-center text-xs leading-relaxed text-muted">
        После ответа вы вернётесь на {returnHost}. Отключить чат можно в админке: «Сайт» →
        «Подключения чатов».
      </p>
    </Card>
  )
}
