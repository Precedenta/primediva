// Выйти из предпросмотра черновиков и вернуться на ту же страницу.
import { cookies, draftMode } from 'next/headers'
import { redirect } from 'next/navigation'

import { safePath } from '@/connector/preview'
import { SHARE_COOKIE } from '@/connector/share'

export const dynamic = 'force-dynamic'

export async function GET(request: Request) {
  ;(await draftMode()).disable()
  ;(await cookies()).delete(SHARE_COOKIE)
  redirect(safePath(new URL(request.url).searchParams.get('path')) ?? '/')
}
